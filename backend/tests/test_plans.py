from app.core.plans import PLANS


def test_plans_are_public_and_match_plans_py(client):
    res = client.get("/api/plans")  # no sign-in
    assert res.status_code == 200
    plans = res.json()["plans"]

    assert [p["key"] for p in plans] == list(PLANS)  # display order is the order in plans.py
    for p in plans:
        source = PLANS[p["key"]]
        for field in ("name", "price", "receipts", "users", "features", "popular"):
            assert p[field] == source[field]
