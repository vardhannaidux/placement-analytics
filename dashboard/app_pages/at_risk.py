import pandas as pd
import streamlit as st

import client

st.title("Student support list")
dept = st.selectbox("Department", [None, "CSE", "AIML", "DS", "IT", "ECE", "EEE", "MECH", "CIVIL", "BIOTECH"], format_func=lambda v: "All" if v is None else str(v))
try:
    r = client.get("/api/v1/analytics/at-risk", department=dept, limit=200)
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()
if not r.get("available"):
    st.info(r.get("reason"), icon=":material/info:")
    st.stop()
st.warning(r["notice"], icon=":material/gavel:")
with st.container(horizontal=True):
    st.metric("Unplaced students scored", r["scored"], border=True)
    st.metric("Flagged for review", r["flagged"], border=True)
    st.metric("Model CV AUC", r["model_cv_auc"], border=True)
if not r["items"]:
    st.success("No unplaced current-batch students for this selection.", icon=":material/check_circle:")
    st.stop()
df = pd.DataFrame(r["items"])
only_flag = st.toggle("Show flagged only", value=True)
if only_flag:
    df = df[df["flag"]]
df["weakest_factors"] = df["weakest_factors"].apply(", ".join)
st.dataframe(df, hide_index=True, column_config={
    "probability": st.column_config.ProgressColumn("Est. placement probability", min_value=0, max_value=1, format="percent"),
    "flag": st.column_config.CheckboxColumn("Flagged")})
st.caption("Viewing this list is recorded in the audit trail.")
