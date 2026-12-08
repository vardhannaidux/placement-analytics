import pandas as pd
import streamlit as st

import client

st.title("Feedback")
with st.form("fb"):
    page = st.selectbox("Which page?", ["Overview", "Breakdowns", "Statistics & model", "Forecast", "Insights",
                                        "Student support list", "Students", "Data upload", "Other"])
    rating = st.feedback("stars")
    comment = st.text_area("What worked, what didn't?", max_chars=1000)
    if st.form_submit_button("Send feedback"):
        if rating is None:
            st.warning("Please choose a star rating.")
        else:
            try:
                client.post("/api/v1/feedback", json={"page": page, "rating": rating + 1, "comment": comment or None})
                st.success("Thanks, feedback recorded.", icon=":material/check_circle:")
            except Exception as e:  # noqa: BLE001
                client.show_error(e)
if "read:feedback" in st.session_state.me["permissions"]:
    try:
        fb = client.get("/api/v1/feedback", limit=100)
        st.subheader(f"All feedback ({fb['total']}, average {fb['average_rating'] or '-'})")
        if fb["items"]:
            st.dataframe(pd.DataFrame(fb["items"]), hide_index=True)
    except Exception as e:  # noqa: BLE001
        client.show_error(e)
