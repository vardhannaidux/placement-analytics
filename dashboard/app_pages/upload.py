import pandas as pd
import streamlit as st

import client

st.title("Data upload")
st.markdown("Upload a CSV with one row per student (and per offer). Required columns: "
            "`student_ref, batch_year, department, cgpa`. See `docs/data_dictionary.md` for all columns.")
f = st.file_uploader("CSV file", type=["csv"])
if f is not None and st.button("Validate and import", type="primary", icon=":material/upload:"):
    try:
        r = client.post("/api/v1/uploads", files={"file": (f.name, f.getvalue(), "text/csv")})
        st.success(f"Upload #{r['job_id']} processed.", icon=":material/check_circle:")
        with st.container(horizontal=True):
            for k in ["rows_received", "students_new", "students_updated", "offers_new", "rows_duplicate", "rows_rejected"]:
                st.metric(k.replace("_", " ").capitalize(), r[k], border=True)
        st.session_state.last_job = r["job_id"]
    except Exception as e:  # noqa: BLE001
        client.show_error(e)

try:
    jobs = client.get("/api/v1/uploads", limit=20)
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()
st.subheader("Upload history")
if not jobs["items"]:
    st.info("No uploads yet.", icon=":material/inbox:")
    st.stop()
st.dataframe(pd.DataFrame(jobs["items"]).drop(columns=["file_sha256"]), hide_index=True)
job = st.selectbox("Inspect rejected rows of upload", [j["id"] for j in jobs["items"]],
                   index=0)
try:
    detail = client.get(f"/api/v1/uploads/{job}")
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()
if detail["rejected_rows"]:
    st.dataframe(pd.DataFrame([{"row": r["row_number"], "errors": "; ".join(r["errors"]),
                                "student_ref": r["raw"].get("student_ref")} for r in detail["rejected_rows"]]),
                 hide_index=True)
else:
    st.success("No rejected rows in this upload.", icon=":material/check_circle:")
