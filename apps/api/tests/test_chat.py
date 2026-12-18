from types import SimpleNamespace
from typing import Any

import pytest
from api.routers.api.v1 import chat as chat_module
from fastapi.testclient import TestClient

from conftest import build_app

CALLER_HEADERS = {"x-apps-token": "tok-caller"}


class FakeAgents:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    async def create_async(self, **kwargs: Any) -> SimpleNamespace:
        self.calls.append(kwargs)
        return SimpleNamespace(id="agent-123")


class FakeConversations:
    def __init__(self) -> None:
        self.created: list[dict[str, Any]] = []
        self.appended: list[dict[str, Any]] = []

    async def create_async(self, **kwargs: Any) -> SimpleNamespace:
        self.created.append(kwargs)
        return SimpleNamespace(
            conversation_id="conv-123",
            outputs=[SimpleNamespace(role="assistant", content="Bonjour ! Comment puis-je aider ?")],
        )

    async def append_async(self, **kwargs: Any) -> SimpleNamespace:
        self.appended.append(kwargs)
        return SimpleNamespace(
            conversation_id=kwargs["conversation_id"],
            outputs=[SimpleNamespace(role="assistant", content=[SimpleNamespace(text="Il fait beau.")])],
        )


class FakeTranscriptions:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    async def create_async(self, **kwargs: Any) -> SimpleNamespace:
        self.calls.append(kwargs)
        return SimpleNamespace(text="  quelle heure est-il à Paris ?  ")


class FakeClient:
    def __init__(self) -> None:
        self.beta = SimpleNamespace(agents=FakeAgents())
        self.conversations = FakeConversations()
        self.audio = SimpleNamespace(transcriptions=FakeTranscriptions())


@pytest.fixture
def fake() -> FakeClient:
    return FakeClient()


@pytest.fixture
def client(fake: FakeClient, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(chat_module, "mistral_client", lambda: fake)
    import api.jumain.agent as agent_module

    monkeypatch.setattr(agent_module, "_agent_id", None)
    return TestClient(build_app())


def test_chat_refuses_a_request_without_a_gateway_token(client: TestClient) -> None:
    res = client.post("/api/v1/chat", json={"message": "bonjour"})
    assert res.status_code == 401


def test_first_message_creates_a_conversation_and_replies_in_french(client: TestClient, fake: FakeClient) -> None:
    res = client.post("/api/v1/chat", json={"message": "bonjour"}, headers=CALLER_HEADERS)

    assert res.status_code == 200
    assert res.json() == {"conversation_id": "conv-123", "reply": "Bonjour ! Comment puis-je aider ?"}
    assert fake.conversations.created[0]["inputs"] == [{"role": "user", "content": "bonjour"}]


def test_the_agent_is_created_once_with_web_search(client: TestClient, fake: FakeClient) -> None:
    for _ in range(2):
        res = client.post("/api/v1/chat", json={"message": "bonjour"}, headers=CALLER_HEADERS)
        assert res.status_code == 200

    assert len(fake.beta.agents.calls) == 1
    assert {"type": "web_search"} in fake.beta.agents.calls[0]["tools"]


def test_a_follow_up_appends_to_the_existing_conversation(client: TestClient, fake: FakeClient) -> None:
    res = client.post(
        "/api/v1/chat",
        json={"message": "et la météo ?", "conversation_id": "conv-123"},
        headers=CALLER_HEADERS,
    )

    assert res.status_code == 200
    assert res.json()["reply"] == "Il fait beau."
    assert fake.conversations.appended[0]["conversation_id"] == "conv-123"


def test_an_empty_reply_is_a_502(client: TestClient, fake: FakeClient) -> None:
    async def empty(**kwargs: Any) -> SimpleNamespace:
        return SimpleNamespace(conversation_id="conv-123", outputs=[])

    fake.conversations.create_async = empty  # type: ignore[method-assign]
    res = client.post("/api/v1/chat", json={"message": "bonjour"}, headers=CALLER_HEADERS)
    assert res.status_code == 502


def test_transcription_returns_the_stripped_text(client: TestClient, fake: FakeClient) -> None:
    res = client.post(
        "/api/v1/chat/transcription",
        files={"audio": ("question.webm", b"fake-bytes", "audio/webm")},
        headers=CALLER_HEADERS,
    )

    assert res.status_code == 200
    assert res.json() == {"text": "quelle heure est-il à Paris ?"}
    call = fake.audio.transcriptions.calls[0]
    assert call["file"]["file_name"] == "question.webm"
    assert call["file"]["content"] == b"fake-bytes"
