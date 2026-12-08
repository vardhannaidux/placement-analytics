"""Thin API client for the dashboard, with caching and graceful fallback.

States handled for every call:
  loading   -> st.spinner while the request runs
  success   -> data returned
  empty     -> caller checks for empty lists
  validation/permission error -> ApiError with the server's code + request id
  fallback  -> API unreachable: last good response from this session is reused
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import httpx
import streamlit as st

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import config  # noqa: E402  (loads .env)

API_URL = os.environ.get("PA_API_URL", config.API_URL).rstrip("/")


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, request_id: str | None = None, details=None):
        super().__init__(message)
        self.status, self.code, self.message, self.request_id, self.details = status, code, message, request_id, details


class ApiUnavailable(Exception):
    pass


def _request(method: str, path: str, key: str | None, **kw):
    headers = {"X-API-Key": key} if key else {}
    try:
        r = httpx.request(method, f"{API_URL}{path}", headers=headers, timeout=30, **kw)
    except httpx.HTTPError as e:
        raise ApiUnavailable(f"Cannot reach the API at {API_URL} ({type(e).__name__}).") from e
    if r.status_code >= 400:
        try:
            err = r.json()["error"]
        except Exception:  # noqa: BLE001
            err = {"code": "HTTP_ERROR", "message": r.text[:300]}
        raise ApiError(r.status_code, err.get("code", "HTTP_ERROR"), err.get("message", ""),
                       err.get("request_id") or r.headers.get("X-Request-ID"), err.get("details"))
    return r.json()


@st.cache_data(ttl=60, max_entries=200, show_spinner=False)
def _cached_get(path: str, key: str, params: tuple):
    return _request("GET", path, key, params=dict(params))


def get(path: str, **params):
    """Cached GET with spinner and stale-data fallback."""
    key = st.session_state.get("api_key")
    params = {k: v for k, v in params.items() if v is not None}
    cache_key = (path, tuple(sorted(params.items())))
    with st.spinner("Loading..."):
        try:
            data = _cached_get(path, key, tuple(sorted(params.items())))
            st.session_state.setdefault("_last_good", {})[cache_key] = data
            return data
        except ApiUnavailable as e:
            stale = st.session_state.get("_last_good", {}).get(cache_key)
            if stale is not None:
                st.warning(f"{e} Showing the last data loaded in this session; it may be out of date.",
                           icon=":material/cloud_off:")
                return stale
            raise


def post(path: str, json=None, files=None):
    key = st.session_state.get("api_key")
    with st.spinner("Working..."):
        out = _request("POST", path, key, json=json, files=files)
    _cached_get.clear()
    return out


def put(path: str, json=None):
    out = _request("PUT", path, st.session_state.get("api_key"), json=json)
    _cached_get.clear()
    return out


def show_error(e: Exception):
    """Render an error state consistently."""
    if isinstance(e, ApiUnavailable):
        st.error(f"{e} Start it with `uvicorn app.api:app` and retry.", icon=":material/cloud_off:")
        if st.button("Retry", icon=":material/refresh:"):
            _cached_get.clear()
            st.rerun()
    elif isinstance(e, ApiError):
        msg = f"**{e.code}** - {e.message}"
        if e.request_id:
            msg += f"  \nRequest ID: `{e.request_id}`"
        if e.status == 403:
            st.warning(msg, icon=":material/lock:")
        else:
            st.error(msg, icon=":material/error:")
        if e.details:
            st.json(e.details, expanded=False)
    else:
        st.exception(e)


def demo_keys() -> dict[str, str]:
    """Demo keys from .env, only for local demos (PA_DEMO_LOGIN=1)."""
    if os.environ.get("PA_DEMO_LOGIN", "1") != "1":
        return {}
    pairs = {"CDC administrator": "PA_ADMIN_KEY", "Placement officer": "PA_ANALYST_KEY", "Department coordinator": "PA_VIEWER_KEY"}
    return {label: os.environ[v] for label, v in pairs.items() if os.environ.get(v)}


def pct(x) -> str:
    return "-" if x is None else f"{x:.1%}"
