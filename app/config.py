from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    database_url: str
    secret_key: str
    LAVAPAY_WEBHOOK_SECRET: str = "super-secret-lavapay-key-2026"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()