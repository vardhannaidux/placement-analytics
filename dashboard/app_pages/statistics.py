import altair as alt
import pandas as pd
import streamlit as st

import client

st.title("Statistics & model")
try:
    tests = client.get("/api/v1/analytics/stat-tests")
    model = client.get("/api/v1/analytics/model")
except Exception as e:  # noqa: BLE001
    client.show_error(e)
    st.stop()

st.subheader("Hypothesis tests")
rows = []
for name, t in tests.items():
    effect = {k: v for k, v in t.items() if k not in ("test", "p_value")}
    rows.append({"question": name.replace("_", " "), "test": t["test"], "p_value": t.get("p_value"),
                 "significant (p<0.05)": (t.get("p_value") is not None and t["p_value"] < 0.05),
                 "effect": ", ".join(f"{k}={v}" for k, v in effect.items() if not isinstance(v, list))})
st.dataframe(pd.DataFrame(rows), hide_index=True, column_config={
    "p_value": st.column_config.NumberColumn(format="%.2e")})
st.caption("Associations only: these tests do not show cause and effect.")

st.subheader("Placement likelihood model")
if not model.get("available"):
    st.info(model.get("reason", "Model unavailable"), icon=":material/info:")
    st.stop()
with st.container(horizontal=True):
    st.metric("Cross-validated AUC", model["cv_auc"], f"{model['cv_auc'] - model['baseline_auc']:+.3f} vs baseline", border=True)
    st.metric("Brier score (lower is better)", model["cv_brier"], f"{model['cv_brier'] - model['baseline_brier']:+.3f} vs baseline",
              delta_color="inverse", border=True)
    st.metric("Training students", model["n_train"], border=True)
st.caption(f"Logistic regression, 5-fold stratified CV. Baseline: {model['baseline']}.")
imp = pd.DataFrame(model["importance"])
st.altair_chart(alt.Chart(imp).mark_bar().encode(
    y=alt.Y("feature:N", sort="-x", title=None), x=alt.X("coef_std:Q", title="Standardised coefficient (log-odds per SD)"),
    color=alt.condition("datum.coef_std > 0", alt.value("#2e7d32"), alt.value("#c62828")),
    tooltip=["feature", "odds_ratio_per_sd", "coef_std"]))
