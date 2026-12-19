from fastapi.testclient import TestClient

from qianle_app.workbench import app


client = TestClient(app)


def test_home_routes_to_standalone_sign_le_ma_page():
    response = client.get("/", follow_redirects=False)

    assert response.status_code == 307
    assert response.headers["location"] == "/app/sign-demo-white-v2.html"


def test_workbench_serves_all_local_runtime_assets():
    for path in (
        "/app/sign-demo-white-v2.html",
        "/app/vue.global.prod.js",
        "/app/qian-workbench.js",
        "/app/qian-tokenpay.js",
        "/app/assets/idle.png",
        "/app/assets/qianle-promise-chat.mp4",
        "/app/demos/qianle-demo-chat.js",
        "/app/demos/qianle-mascot-fx.js",
        "/app/demos/qianle-concerns.js",
        "/app/demos/qianle-concerns.css",
    ):
        response = client.get(path)
        assert response.status_code == 200, path


def test_product_intro_demo_and_its_assets_are_self_contained():
    response = client.get("/app/demos/product-intro.html")

    assert response.status_code == 200
    assert "qianle-concerns.css" in response.text
    assert "qianle-demo-chat.js" in response.text
    assert client.get("/app/assets/qianle-promise-chat.mp4").status_code == 200


def test_demo_index_links_to_the_workbench_and_both_demos():
    response = client.get("/app/demos/")

    assert response.status_code == 200
    assert "../sign-demo-white-v2.html" in response.text
    assert "product-intro.html" in response.text
    assert "mascot-gallery.html" in response.text


def test_mascot_gallery_uses_the_bundled_web_component():
    response = client.get("/app/demos/mascot-gallery.html")

    assert response.status_code == 200
    assert "mascot-blob.cdn.js" in response.text
    assert "签签动效展示" in response.text
    assert client.get("/app/demos/mascot-blob.cdn.js").status_code == 200


def test_main_page_uses_product_name_and_fresh_archive_database():
    response = client.get("/app/sign-demo-white-v2.html")

    assert "<title>签了吗</title>" in response.text
    store = (app.state.frontend_root / "qian-review-store.js").read_text(encoding="utf-8")
    assert "indexedDB.open('qianle-review-archive-v1'" in store
    assert "indexedDB.open('qian-review-archive-v1'" not in store
