import altair as alt
import pandas as pd
import streamlit as st

import client

st.title("Forecast")
dept = st.selectbox("Department", [None, "CSE", "AIML", "DS", "IT", "ECE", "EEE", "MECH", "CIVIL", "BIOTECH"], format_func=lambda v: "All" if v is None else str(v))
try:
    f = client.get("/api/v1/analytics/forecast", department=dept)
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()
if not f.get("available"):
    st.info(f.get("reason"), icon=":material/info:")
    st.stop()
lo, hi = f["interval_approx_95"]
with st.container(horizontal=True):
    st.metric(f"Forecast placement rate, batch {f['target_batch']}", client.pct(f["forecast_rate"]), border=True)
    st.metric("Approx. 95% interval", f"{client.pct(lo)} - {client.pct(hi)}", border=True)
    st.metric("Selected method", f["selected_method"].replace("_", " "), border=True)
hist = pd.DataFrame(f["history"])
pt = pd.DataFrame([{"batch_year": f["target_batch"], "rate": f["forecast_rate"], "lo": lo, "hi": hi}])
base = alt.Chart(hist).mark_line(point=True).encode(
    x=alt.X("batch_year:O", title="Batch"), y=alt.Y("rate:Q", axis=alt.Axis(format="%"), scale=alt.Scale(zero=False), title="Placement rate"))
fc = alt.Chart(pt).mark_point(shape="diamond", size=150, filled=True, color="orange").encode(x="batch_year:O", y="rate:Q")
err = alt.Chart(pt).mark_rule(color="orange").encode(x="batch_year:O", y="lo:Q", y2="hi:Q")
st.altair_chart(base + fc + err)
st.subheader("Backtest (rolling origin)")
st.caption("Each method predicts a past batch from earlier batches only. Lower error is better; "
           f"baseline is {f['baseline_method'].replace('_', ' ')}.")
st.dataframe(pd.DataFrame(f["scores"]).T.rename_axis("method").reset_index(), hide_index=True)
st.dataframe(pd.DataFrame(f["backtest"]), hide_index=True)
st.warning(f["note"], icon=":material/warning:")
