from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    database_hostname:str
    database_port:str
    database_password:str
    database_name:str
    database_username:str
    secret_key:str
    algorithm:str
    expiration_time:int
    cors_origins:str = "*"
    # Optional SSL mode for the database connection (e.g. "require" for Neon).
    # Empty means the driver default — local Postgres keeps working unchanged.
    database_ssl_mode:str = ""

    class Config():
        env_file = ".env"

settings=Settings()

