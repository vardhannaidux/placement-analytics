"""Placement analytics dashboard (Streamlit). Run: streamlit run dashboard/streamlit_app.py"""
import streamlit as st

import client

st.set_page_config(page_title="Placement analytics", page_icon=":material/school:", layout="wide")

if "api_key" not in st.session_state:
    st.session_state.api_key = None
    st.session_state.me = None


def sign_in(key: str):
    st.session_state.api_key = key
    try:
        st.session_state.me = client.get("/api/v1/me")
    except Exception as e:  # noqa: BLE001
        st.session_state.api_key = None
        st.session_state.me = None
        st.session_state.login_error = e


with st.sidebar:
    st.markdown("### :material/school: Placement analytics")
    me = st.session_state.me
    if me:
        st.markdown(f"Signed in as **{me['username']}**  \nRole: `{me['role']}`")
        if st.button("Sign out", icon=":material/logout:"):
            st.session_state.api_key = None
            st.session_state.me = None
            st.rerun()
    else:
        with st.form("login"):
            key = st.text_input("API key", type="password")
            if st.form_submit_button("Sign in", icon=":material/login:") and key:
                sign_in(key.strip())
                st.rerun()
        demo = client.demo_keys()
        if demo:
            st.caption("Local demo sign-in")
            for label, k in demo.items():
                if st.button(label, key=f"demo_{label}"):
                    sign_in(k)
                    st.rerun()
        if "login_error" in st.session_state:
            client.show_error(st.session_state.pop("login_error"))

perms = set((st.session_state.me or {}).get("permissions", []))


def page(path, title, icon, perm=None):
    return st.Page(path, title=title, icon=icon) if (perm is None or perm in perms) else None


if not st.session_state.me:
    nav = st.navigation([st.Page("app_pages/welcome.py", title="Welcome", icon=":material/home:")])
else:
    sections = {
        "Analytics": [
            page("app_pages/overview.py", "Overview", ":material/dashboard:"),
            page("app_pages/breakdowns.py", "Breakdowns", ":material/bar_chart:"),
            page("app_pages/statistics.py", "Statistics & model", ":material/functions:"),
            page("app_pages/forecast.py", "Forecast", ":material/trending_up:"),
            page("app_pages/insights.py", "Insights", ":material/lightbulb:"),
        ],
        "Operations": [
            page("app_pages/at_risk.py", "Student support list", ":material/support:", "read:at_risk"),
            page("app_pages/students.py", "Students", ":material/person_search:", "read:students"),
            page("app_pages/upload.py", "Data upload", ":material/upload_file:", "upload"),
        ],
        "Admin": [
            page("app_pages/admin.py", "Audit & settings", ":material/admin_panel_settings:", "admin:audit"),
            page("app_pages/feedback.py", "Feedback", ":material/rate_review:"),
        ],
    }
    nav = st.navigation({s: [p for p in ps if p] for s, ps in sections.items() if any(ps)})

nav.run()
