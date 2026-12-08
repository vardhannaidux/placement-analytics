import altair as alt
import pandas as pd
import streamlit as st

import client

st.title("Overview")
st.caption("Completed placement seasons only; the current batch is shown separately.")

try:
    s = client.get("/api/v1/analytics/summary")
    years = client.get("/api/v1/analytics/breakdown", by="batch_year")["groups"]
    depts = client.get("/api/v1/analytics/breakdown", by="department")["groups"]
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()

if not s["students"]:
    st.info("No completed-batch data yet. Upload a CSV on the Data upload page.", icon=":material/inbox:")
    st.stop()

trend = [g["placement_rate"] for g in years if not g.get("suppressed")]
ci = s["placement_rate_ci95"]
with st.container(horizontal=True):
    st.metric("Placement rate", client.pct(s["placement_rate"]), border=True, chart_data=trend,
              chart_type="line", help=f"95% CI {client.pct(ci[0])}-{client.pct(ci[1])}")
    st.metric("Students (completed)", f"{s['students']:,}", border=True)
    st.metric("Median package", f"{s['median_package_lpa']} LPA", border=True)
    st.metric("Highest package", f"{s['max_package_lpa']} LPA", border=True)
    st.metric("Recruiters", s.get("recruiters", 0), border=True)
cur = s["current_batch"]
st.caption(f"Current batch {cur['batch_year']}: {cur['placed_so_far']} of {cur['students']} placed so far "
           "(season in progress, excluded from rates above).")

c1, c2 = st.columns(2)
with c1, st.container(border=True):
    st.subheader("Placement rate by batch")
    df = pd.DataFrame([g for g in years if not g.get("suppressed")])
    band = alt.Chart(df).mark_area(opacity=0.2).encode(
        x=alt.X("group:O", title="Batch"), y=alt.Y("ci95_low:Q", title="Placement rate", axis=alt.Axis(format="%")),
        y2="ci95_high:Q")
    line = alt.Chart(df).mark_line(point=True).encode(
        x="group:O", y="placement_rate:Q",
        tooltip=["group", alt.Tooltip("placement_rate", format=".1%"), "students"])
    st.altair_chart(band + line)
    st.caption("Shaded band: 95% Wilson confidence interval.")
with c2, st.container(border=True):
    st.subheader("Placement rate by department")
    df = pd.DataFrame([g for g in depts if not g.get("suppressed")])
    bars = alt.Chart(df).mark_bar().encode(
        y=alt.Y("group:N", sort="-x", title=None), x=alt.X("placement_rate:Q", axis=alt.Axis(format="%"), title="Placement rate"),
        tooltip=["group", alt.Tooltip("placement_rate", format=".1%"), "students", "median_package_lpa"])
    err = alt.Chart(df).mark_rule().encode(y=alt.Y("group:N", sort="-x"), x="ci95_low:Q", x2="ci95_high:Q")
    rule = alt.Chart(pd.DataFrame({"x": [s["placement_rate"]]})).mark_rule(strokeDash=[4, 4]).encode(x="x:Q")
    st.altair_chart(bars + err + rule)
    st.caption("Dashed line: institute average. Whiskers: 95% CI.")
