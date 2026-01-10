from fastapi import Depends, HTTPException,status
from jose import JWTError, jwt
from fastapi.security import OAuth2PasswordBearer
from datetime import datetime,timedelta
from . import models,database
from . config import settings

scheme=OAuth2PasswordBearer(tokenUrl="login")

SECRET_KEY=settings.secret_key
ALGORITHM=settings.algorithm
EXPIRATION_TIME=settings.expiration_time

def create_token(payload:dict):
    to_encode=payload.copy()
    expire=datetime.utcnow()+timedelta(minutes=EXPIRATION_TIME)
    to_encode.update({"exp":expire})
    encode_jwt=jwt.encode(to_encode, SECRET_KEY,algorithm=ALGORITHM)

    return encode_jwt

def verify_token(token:str, credentials_exception):
    try:
        payload=jwt.decode(token,SECRET_KEY,algorithms=[ALGORITHM])
        user_id:int=payload.get("user_id")
        if user_id is None:
            raise credentials_exception
        
        token_data=models.TokenData(id=user_id)

    except JWTError:
        raise credentials_exception
    
    return token_data

def get_current_user(db:database.SessionLocal, token:str):
    credentials_exception=HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Couldnot validate credentials", headers={"WWW-Authenticate": "Bearer"})

    payload=verify_token(token, credentials_exception)

    user=db.get(models.User, payload.id)
    if user is None:
        raise credentials_exception
    return user
                    