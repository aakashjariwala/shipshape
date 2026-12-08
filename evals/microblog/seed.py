# Made-up users and posts for screenshots. Run: DATABASE_URL=sqlite:///... python .shipshape/seed.py
import sys, os
from datetime import datetime, timedelta, timezone
sys.path.insert(0, os.getcwd())
from app import create_app, db
from app.models import User, Post, Message
from werkzeug.security import generate_password_hash

app = create_app()
people = [
    ("demo", "Building a little blog app to learn Flask."),
    ("maya", "Coffee, climbing and Python."),
    ("leo", "Writes about databases. Mostly Postgres."),
    ("ines", "Front-end dev. Cats. Bad puns."),
    ("tomas", "Learning Spanish and SQL at the same time."),
]
posts = [
    ("maya", "Finally sent my first pull request to an open-source project!", 0.5),
    ("leo", "Indexes are not magic, but they are close.", 2),
    ("ines", "Dark mode shipped. My eyes thank me.", 5),
    ("tomas", "Hoy aprendí sobre JOINs. Mi cerebro está lleno.", 8),
    ("demo", "Hello world! This is my first microblog post.", 26),
    ("maya", "Weekend project: a habit tracker in 200 lines.", 30),
    ("leo", "Migration day. Backups first, always.", 49),
    ("ines", "Spent an hour centering a div. Worth it.", 72),
]
with app.app_context():
    db.drop_all(); db.create_all()
    users = {}
    for name, about in people:
        u = User(username=name, email=f"{name}@example.com", about_me=about)
        # pbkdf2: works on Pythons built without hashlib.scrypt (macOS system Python)
        u.password_hash = generate_password_hash("demo-password", method="pbkdf2:sha256")
        db.session.add(u); users[name] = u
    db.session.commit()
    me = users["demo"]
    for other in ("maya", "leo", "ines"):
        me.follow(users[other])
    now = datetime.now(timezone.utc)
    for who, body, hours in posts:
        db.session.add(Post(body=body, author=users[who], timestamp=now - timedelta(hours=hours), language="en" if who != "tomas" else "es"))
    db.session.add(Message(author=users["maya"], recipient=me, body="Want to pair on the search feature this week?", timestamp=now - timedelta(hours=3)))
    db.session.commit()
    print("seeded", len(people), "users,", len(posts), "posts")
