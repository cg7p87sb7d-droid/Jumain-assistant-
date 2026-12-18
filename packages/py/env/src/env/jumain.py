from env._base import BaseEnv


class Env(BaseEnv):
    jumain_chat_model: str = "mistral-large-latest"
    jumain_transcription_model: str = "voxtral-small-latest"


env = Env()
