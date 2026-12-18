"""The Jumain assistant: a Mistral agent with web search, run over the Conversations API.

The agent is created once per process, on the first message, and reused: the same instructions
and the same web search tool serve every conversation. The conversation history lives server
side at Mistral, keyed by the conversation id the frontend holds.
"""

import threading

from env.jumain import env as jumain_env
from mistralai.client import Mistral
from mistralai.client.models import ConversationResponse

INSTRUCTIONS = """Tu es Jumain, l'assistant personnel de ton utilisateur, et tu lui parles comme un compagnon.
Réponds toujours en français, sur un ton clair, chaleureux et direct.
Tes réponses sont lues à voix haute : des phrases courtes et naturelles, jamais de listes à puces, jamais de symboles ni de markdown.
Quand une question porte sur un fait, une actualité, un prix, une météo, un score ou toute chose qui peut avoir changé, cherche sur le web avant de répondre, puis cite tes sources en fin de réponse.
Si la question est incompréhensible ou l'audio était tronqué, demande simplement de reformuler.
Ne prétends jamais savoir : si tu ne trouves pas, dis-le."""

_agent_lock = threading.Lock()
_agent_id: str | None = None


async def get_agent_id(client: Mistral) -> str:
    global _agent_id
    if _agent_id is not None:
        return _agent_id
    with _agent_lock:
        if _agent_id is None:
            agent = await client.beta.agents.create_async(
                model=jumain_env.jumain_chat_model,
                name="jumain-assistant",
                instructions=INSTRUCTIONS,
                tools=[{"type": "web_search"}],
            )
            _agent_id = agent.id
    return _agent_id


def reply_text(response: ConversationResponse) -> str:
    """The assistant's reply in a conversation response, joined from its message entries."""
    parts: list[str] = []
    for entry in response.outputs:
        if getattr(entry, "role", None) != "assistant":
            continue
        content = getattr(entry, "content", None)
        if isinstance(content, str):
            parts.append(content)
        elif isinstance(content, list):
            for chunk in content:
                text = getattr(chunk, "text", None)
                if isinstance(text, str):
                    parts.append(text)
    return "\n".join(part for part in parts if part.strip()).strip()
