def main() -> None:
    """Run the standalone 签了吗 workbench on its loopback address."""
    import uvicorn

    uvicorn.run("qianle_app.workbench:app", host="127.0.0.1", port=8310)
