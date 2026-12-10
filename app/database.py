from typing import Annotated
from fastapi import Depends
from sqlmodel import Session, create_engine,SQLModel
from .config import settings

DATABASE_URL=f"postgresql://{settings.database_username}:{settings.database_password}@{settings.database_hostname}:{settings.database_port}/{settings.database_name}"

# Hosted databases (Neon, Supabase, RDS) require TLS; append it only when configured.
if settings.database_ssl_mode:
    DATABASE_URL += f"?sslmode={settings.database_ssl_mode}"

engine = create_engine(DATABASE_URL)

def get_session():
    with Session(engine) as session:
        yield session

SessionLocal=Annotated[Session, Depends(get_session)]
