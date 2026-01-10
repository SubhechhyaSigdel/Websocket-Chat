from typing import List
from fastapi import WebSocket, WebSocketDisconnect, APIRouter
from sqlmodel import Session
from app import oauth2, database, models

router = APIRouter(tags=["websocket"])

class ConnectionManager:
    def __init__(self):
        # Stores all active WebSocket connections
        self.active_connections: List[models.Connection] = []

    # Add a new connection
    def connect(self, connection: models.Connection):
        self.active_connections.append(connection)

    # Remove a disconnected connection
    def disconnect(self, connection: models.Connection):
        if connection in self.active_connections:
            self.active_connections.remove(connection)

    # Broadcast a message to all connected clients
    async def broadcast_message(self, message: str):
        disconnected = []

        # Loop over all active connections
        for connection in self.active_connections:
            websocket = connection.websocket
            try:
                await websocket.send_text(message)
            except Exception:
                disconnected.append(connection)

        # Remove disconnected websockets
        for conn in disconnected:
            self.disconnect(conn)

# Single manager instance for the app
manager = ConnectionManager()


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    # Get token from query params
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=1008)
        return

    # DB session
    db = Session(database.engine)
    user = oauth2.get_current_user(db, token)
    if user is None:
        await websocket.close(code=1008)
        db.close()
        return

    # Accept WebSocket connection
    await websocket.accept()

    # Create connection object
    connection = models.Connection(
        websocket=websocket,
        user_id=user.id,
        username=user.name
    )

    manager.connect(connection)
    await manager.broadcast_message(f"{user.name} has joined the chat.")

    try:
        while True:
            data = await websocket.receive_text()
            await manager.broadcast_message(f"{user.name} says: {data}")

    except WebSocketDisconnect:
        manager.disconnect(connection)
        await manager.broadcast_message(f"{user.name} has left the chat.")

    finally:
        db.close()
