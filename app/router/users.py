from fastapi import APIRouter, Depends, HTTPException,status
from sqlmodel import select

from .. import models, database,utils,oauth2
from fastapi.security.oauth2 import OAuth2PasswordRequestForm

router=APIRouter(
    prefix="/users",
    tags= ["user"]
)

@router.post("/", response_model=models.UserResponse)
def register_user(user_data: models.UserCreate, db: database.SessionLocal):
    user = db.exec(select(models.User).where(models.User.email == user_data.email)).first()

    if user:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Email {user_data.email} already exists.")
    
    hashed_password = utils.hash(user_data.password)
    user = models.User(name=user_data.name, email=user_data.email, password=hashed_password)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user

