import streamlit as st

st.title("Placement analytics dashboard & insights engine")
st.markdown(
    "Sign in from the sidebar with your API key. What you can see depends on your role:\n\n"
    "| Role | Can do |\n|---|---|\n"
    "| **Department coordinator** (HOD, reviewer) | Aggregate dashboards, forecasts, insight reports, feedback |\n"
    "| **Placement officer** (analyst) | Everything above + student records, uploads, running insights, support list |\n"
    "| **Admin** | Everything above + users, audit trail, configuration |\n"
)
st.info("All data in this demo is synthetic. No real student records are used.", icon=":material/info:")
