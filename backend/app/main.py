import asyncio
from contextlib import asynccontextmanager, suppress
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .api import prune_sessions, router
from .datasets import DatasetError


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"


async def cleanup() -> None:
    while True:
        await asyncio.sleep(60)
        prune_sessions()


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(cleanup())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(title="DataLens API", version="0.2.0", lifespan=lifespan)
app.include_router(router)


@app.exception_handler(DatasetError)
async def dataset_error(_: Request, error: DatasetError) -> JSONResponse:
    return JSONResponse(status_code=error.status, content={"code": error.code})


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"code": "invalid_request"})


@app.middleware("http")
async def disable_dataset_caching(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/datasets"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse()
