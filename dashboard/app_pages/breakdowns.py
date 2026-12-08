import altair as alt
import pandas as pd
import streamlit as st

import client

st.title("Breakdowns")
DIMS = {"Department": "department", "Batch": "batch_year", "CGPA band": "cgpa_band",
        "Internships": "internship_group", "Backlogs": "backlog_group"}
with st.container(horizontal=True):
    dim = st.segmented_control("Group by", list(DIMS), default="Department")
    batch = st.selectbox("Batch", [None, 2022, 2023, 2024, 2025, 2026], format_func=lambda v: "All completed" if v is None else str(v))
    dept = st.selectbox("Department", [None, "CSE", "AIML", "DS", "IT", "ECE", "EEE", "MECH", "CIVIL", "BIOTECH"], format_func=lambda v: "All" if v is None else str(v))
dim = dim or "Department"
try:
    res = client.get("/api/v1/analytics/breakdown", by=DIMS[dim], batch_year=batch, department=dept)
    rec = client.get("/api/v1/analytics/recruiters", batch_year=batch, department=dept)
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()
groups = res["groups"]
if not groups:
    st.info("No data for this selection.", icon=":material/inbox:")
    st.stop()
df = pd.DataFrame(groups)
shown = df[~df["suppressed"]]
if df["suppressed"].any():
    st.caption(f"Groups with fewer than {res['min_cell_size']} students are suppressed for privacy.")
with st.container(border=True):
    st.subheader(f"Placement rate by {dim.lower()}")
    if shown.empty:
        st.info("All groups are below the minimum size.", icon=":material/visibility_off:")
    else:
        st.altair_chart(alt.Chart(shown).mark_bar().encode(
            x=alt.X("group:N", title=None, sort=None), y=alt.Y("placement_rate:Q", axis=alt.Axis(format="%")),
            tooltip=["group", alt.Tooltip("placement_rate", format=".1%"), "students", "median_package_lpa"]))
st.dataframe(df, hide_index=True, column_config={
    "placement_rate": st.column_config.ProgressColumn("Rate", format="percent", min_value=0, max_value=1),
    "ci95_low": st.column_config.NumberColumn("CI low", format="percent"),
    "ci95_high": st.column_config.NumberColumn("CI high", format="percent")})
c1, c2 = st.columns(2)
with c1, st.container(border=True):
    st.subheader("Top recruiters")
    st.dataframe(pd.DataFrame(rec["companies"]).head(12), hide_index=True)
with c2, st.container(border=True):
    st.subheader("Offers by company tier")
    if rec["tiers"]:
        st.altair_chart(alt.Chart(pd.DataFrame(rec["tiers"])).mark_arc(innerRadius=50).encode(
            theta="offers:Q", color="tier:N", tooltip=["tier", "offers", "median_package"]))
