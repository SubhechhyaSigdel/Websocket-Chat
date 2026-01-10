from pydantic import EmailStr
from sqlmodel import TIMESTAMP, Column, String, SQLModel, Field
from typing import Optional
from datetime import datetime
from fastapi import WebSocket

class UserBase(SQLModel):
    email:EmailStr = Field(unique=True)
    password: str

class UserCreate(UserBase):
    name:str

class UserLogin(UserBase):
    pass 

class UserResponse(SQLModel):
    id: int
    name:str
    email:EmailStr
    created_at: datetime

class User(UserBase, table=True):
    __tablename__="users"
    id: int | None = Field(default=None, primary_key=True)
    created_at: datetime | None = Field(default_factory=datetime.now, sa_column=Column(TIMESTAMP(timezone=True), server_default=("now()")))
    name: str=Field(nullable=False)

class Token(SQLModel):
    access_token:str
    token_type: str
    name: str

class TokenData(SQLModel):
    id: Optional[int] = None

class Connection():
    def __init__(self, websocket:WebSocket,user_id, username: str):
        self.websocket=websocket
        self.user_id=user_id
        self.username=username
        
