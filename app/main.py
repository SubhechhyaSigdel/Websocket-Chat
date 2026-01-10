from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
import os
from app import database, oauth2
from app.router import websocket
from . router import auth,users

app=FastAPI()

# Enable CORS for frontend requests
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(websocket.router)
app.include_router(auth.router)
app.include_router(users.router)

# Serve static files from chat-frontend directory
static_dir = os.path.join(os.path.dirname(__file__), "..", "chat-frontend")

app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")

# Serve index.html as the root
@app.get("/")
async def get_root():
    return FileResponse(os.path.join(static_dir, "index.html"))

