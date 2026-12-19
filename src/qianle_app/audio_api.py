"""Shared recording upload endpoint for the full API and standalone workbench."""

from fastapi import APIRouter, HTTPException, UploadFile

from .transcribe import AudioError, check_audio, transcribe

router = APIRouter(tags=["录音转写"])


@router.post("/audio/transcribe")
async def transcribe_audio(file: UploadFile) -> dict:
    data = await file.read()
    try:
        check_audio(file.filename or "", len(data))
        result = await transcribe(file.filename or "", data)
    except AudioError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"filename": file.filename or "", **result}
