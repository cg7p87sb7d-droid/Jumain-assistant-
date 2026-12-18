from fastapi import APIRouter, HTTPException, UploadFile, status
from mistralai.client import Mistral
from pydantic import BaseModel

from api.jumain.agent import get_agent_id, reply_text
from env.jumain import env as jumain_env
from utils.mistral import mistral_client

router = APIRouter()


class ChatMessage(BaseModel):
    message: str
    conversation_id: str | None = None


class ChatReply(BaseModel):
    conversation_id: str
    reply: str


class Transcription(BaseModel):
    text: str


@router.post("", operation_id="send_chat_message", summary="Send a message to Jumain and get its reply")
async def send_message(body: ChatMessage) -> ChatReply:
    client = mistral_client()
    inputs = [{"role": "user", "content": body.message}]
    try:
        if body.conversation_id:
            response = await client.conversations.append_async(
                conversation_id=body.conversation_id,
                inputs=inputs,
            )
        else:
            agent_id = await get_agent_id(client)
            response = await client.conversations.create_async(agent_id=agent_id, inputs=inputs)
    except Exception as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Jumain n'a pas pu répondre : réessayez dans un instant.",
        ) from error
    reply = reply_text(response)
    if not reply:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Jumain n'a rien répondu : reformulez la question.",
        )
    return ChatReply(conversation_id=response.conversation_id, reply=reply)


@router.post("/transcription", operation_id="transcribe_audio", summary="Transcribe a spoken question with Voxtral")
async def transcribe(audio: UploadFile) -> Transcription:
    content = await audio.read()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="L'enregistrement est vide : réessayez.",
        )
    client = mistral_client()
    try:
        result = await client.audio.transcriptions.create_async(
            model=jumain_env.jumain_transcription_model,
            file={
                "file_name": audio.filename or "question.webm",
                "content": content,
                "content_type": audio.content_type or "audio/webm",
            },
        )
    except Exception as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="La transcription a échoué : réessayez.",
        ) from error
    return Transcription(text=(result.text or "").strip())
