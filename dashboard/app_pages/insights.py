import pandas as pd
import streamlit as st

import client

st.title("Insights")
can_run = "run:insights" in st.session_state.me["permissions"]
SEV = {"high": ("red", ":material/priority_high:"), "medium": ("orange", ":material/report:"),
       "info": ("blue", ":material/info:")}

if can_run:
    with st.form("run"):
        note = st.text_input("Note for this run (optional)", max_chars=200)
        if st.form_submit_button("Generate insight report", icon=":material/auto_awesome:", type="primary"):
            try:
                r = client.post("/api/v1/insights/run", json={"note": note or None})
                st.session_state.selected_report = r["id"]
                st.success(f"Report #{r['id']} generated in {r['duration_ms']} ms.", icon=":material/check_circle:")
            except Exception as e:  # noqa: BLE001
                client.show_error(e)

try:
    hist = client.get("/api/v1/insights", limit=50)
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()
if not hist["items"]:
    st.info("No insight reports yet." + (" Generate one above." if can_run else " Ask a placement officer to run one."),
            icon=":material/inbox:")
    st.stop()
ids = [i["id"] for i in hist["items"]]
labels = {i["id"]: f"#{i['id']} - {i['created_at']} by {i['created_by']} ({i['n_insights']} insights)" for i in hist["items"]}
sel = st.selectbox("Report", ids, format_func=labels.get,
                   index=ids.index(st.session_state.get("selected_report")) if st.session_state.get("selected_report") in ids else 0)
try:
    rep = client.get(f"/api/v1/insights/{sel}")
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()
if rep.get("warning"):
    st.warning(rep["warning"])
st.caption(rep.get("caveat", ""))
for ins in rep["insights"]:
    color, icon = SEV[ins["severity"]]
    with st.container(border=True):
        st.markdown(f":{color}-badge[{icon} {ins['severity']}] **{ins['title']}**")
        st.markdown(ins["finding"])
        st.markdown(f":material/arrow_forward: {ins['recommendation']}")
        with st.expander("Evidence"):
            st.json(ins["evidence"])
st.download_button("Download report (JSON)", data=pd.Series(rep).to_json(), file_name=f"insights_{sel}.json",
                   icon=":material/download:")
