import pandas as pd
import streamlit as st

import client

st.title("Students")
with st.container(horizontal=True):
    batch = st.selectbox("Batch", [None, 2022, 2023, 2024, 2025, 2026, 2027], format_func=lambda v: "All" if v is None else str(v))
    dept = st.selectbox("Department", [None, "CSE", "AIML", "DS", "IT", "ECE", "EEE", "MECH", "CIVIL", "BIOTECH"], format_func=lambda v: "All" if v is None else str(v))
    placed = st.selectbox("Status", [None, True, False], format_func=lambda v: {None: "All", True: "Placed", False: "Not placed"}[v])
    page_no = st.number_input("Page", min_value=1, value=1, step=1)
try:
    res = client.get("/api/v1/students", batch_year=batch, department=dept, placed=placed, limit=50, offset=(page_no - 1) * 50)
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()
st.caption(f"{res['total']:,} students match; page {page_no} of {max(1, -(-res['total'] // 50))}")
if not res["items"]:
    st.info("No students match these filters.", icon=":material/inbox:")
    st.stop()
st.dataframe(pd.DataFrame(res["items"]).drop(columns=["id", "source_job_id"]), hide_index=True)

st.subheader("Look up or update a student")
ref = st.text_input("Student ref", placeholder="e.g. S2026CS001")
if ref:
    try:
        s = client.get(f"/api/v1/students/{ref.strip()}")
        st.json(s, expanded=False)
        if "write:students" in st.session_state.me["permissions"]:
            with st.form("offer"):
                st.markdown("**Record an offer**")
                company = st.text_input("Company")
                tier = st.selectbox("Tier", ["Super Dream", "Dream", "Mass"])
                pkg = st.number_input("Package (LPA)", min_value=0.6, max_value=199.0, value=4.0)
                date = st.date_input("Offer date")
                if st.form_submit_button("Save offer"):
                    try:
                        client.post(f"/api/v1/students/{ref.strip()}/offers",
                                    json={"company": company, "company_tier": tier, "package_lpa": pkg, "offer_date": str(date)})
                        st.success("Offer saved.", icon=":material/check_circle:")
                    except Exception as e:  # noqa: BLE001
                        client.show_error(e)
    except Exception as e:  # noqa: BLE001
        client.show_error(e)
