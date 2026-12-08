import pandas as pd
import streamlit as st

import client

st.title("Audit & settings")
tab_audit, tab_cfg, tab_users = st.tabs(["Audit trail", "Configuration", "Users"])
with tab_audit:
    action = st.text_input("Filter by action (e.g. upload.completed)")
    try:
        a = client.get("/api/v1/audit", action=action or None, limit=200)
        st.caption(f"{a['total']} events")
        st.dataframe(pd.DataFrame(a["items"]), hide_index=True)
    except Exception as e:  # noqa: BLE001
        client.show_error(e)
with tab_cfg:
    try:
        cfg = client.get("/api/v1/config")
        with st.form("cfg"):
            cb = st.number_input("Current batch year", 2000, 2100, int(cfg["current_batch_year"]))
            mc = st.number_input("Minimum group size shown", 1, 100, int(cfg["min_cell_size"]))
            sl = st.number_input("Significance level", 0.001, 0.2, float(cfg["significance_level"]), format="%.3f")
            th = st.slider("Support-list threshold", 0.05, 0.95, float(cfg["at_risk_threshold"]))
            rd = st.number_input("Audit retention (days)", 30, 3650, int(cfg["audit_retention_days"]))
            if st.form_submit_button("Save"):
                try:
                    client.put("/api/v1/config", json={"current_batch_year": cb, "min_cell_size": mc,
                                                       "significance_level": sl, "at_risk_threshold": th,
                                                       "audit_retention_days": rd})
                    st.success("Saved.", icon=":material/check_circle:")
                except Exception as e:  # noqa: BLE001
                    client.show_error(e)
    except Exception as e:  # noqa: BLE001
        client.show_error(e)
with tab_users:
    try:
        st.dataframe(pd.DataFrame(client.get("/api/v1/users")["items"]), hide_index=True)
        with st.form("newuser"):
            u = st.text_input("Username (lowercase)")
            role = st.selectbox("Role", ["viewer", "analyst", "admin"])
            if st.form_submit_button("Create user"):
                try:
                    r = client.post("/api/v1/users", json={"username": u, "role": role})
                    st.success("User created. Copy this key now; it will not be shown again.")
                    st.code(r["api_key"])
                except Exception as e:  # noqa: BLE001
                    client.show_error(e)
    except Exception as e:  # noqa: BLE001
        client.show_error(e)
