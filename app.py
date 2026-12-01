from flask import Flask, request, jsonify
from flask_cors import CORS
from dotenv import load_dotenv
import requests
import os
import time
import sqlite3

# =====================================
# AURA BY SANSKAR - VERSION 3.2
# AI PERSONALITY + SMART MEMORY
# =====================================

load_dotenv()

app = Flask(__name__)
CORS(app)

API_KEY = os.getenv("GROQ_API_KEY")
MODEL = "openai/gpt-oss-20b"

API_URL = "https://api.groq.com/openai/v1/chat/completions"

DB_NAME = "aura_memory.db"


# =====================================
# DATABASE
# =====================================

def get_db():

    connection = sqlite3.connect(DB_NAME)
    connection.row_factory = sqlite3.Row

    return connection


def initialize_database():

    connection = get_db()

    connection.execute("""
        CREATE TABLE IF NOT EXISTS memories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            memory TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    connection.execute("""
        CREATE TABLE IF NOT EXISTS chat_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    connection.commit()
    connection.close()

    @app.route("/api/history", methods=["GET"])
def get_chat_history():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT id, role, message, created_at
        FROM chat_history
        ORDER BY id ASC
    """)

    messages = [dict(row) for row in cursor.fetchall()]
    conn.close()

    return jsonify({"messages": messages})


@app.route("/api/history", methods=["POST"])
def save_chat_history():
    data = request.get_json()
    role = data.get("role")
    message = data.get("message", "").strip()

    if role not in ["user", "assistant"] or not message:
        return jsonify({"error": "Invalid message"}), 400

    conn = get_db()
    cursor = conn.cursor()

    cursor.execute(
        "INSERT INTO chat_history (role, message) VALUES (?, ?)",
        (role, message)
    )

    conn.commit()
    conn.close()

    return jsonify({"success": True})


@app.route("/api/history", methods=["DELETE"])
def clear_chat_history():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute("DELETE FROM chat_history")

    conn.commit()
    conn.close()

    return jsonify({"success": True})


initialize_database()


# =====================================
# MEMORY FUNCTIONS
# =====================================

def save_memory(memory):

    connection = get_db()

    connection.execute(
        "INSERT INTO memories (memory) VALUES (?)",
        (memory,)
    )

    connection.commit()
    connection.close()


def get_memories():

    connection = get_db()

    rows = connection.execute(
        """
        SELECT id, memory, created_at
        FROM memories
        ORDER BY id DESC
        """
    ).fetchall()

    connection.close()

    return [dict(row) for row in rows]


def delete_memory(memory_id):

    connection = get_db()

    connection.execute(
        "DELETE FROM memories WHERE id = ?",
        (memory_id,)
    )

    connection.commit()
    connection.close()


def clear_memories():

    connection = get_db()

    connection.execute("DELETE FROM memories")

    connection.commit()
    connection.close()


# =====================================
# AI PERSONALITY SETTINGS
# =====================================

PERSONALITIES = {

    "friendly": """
Use a friendly, warm and approachable personality.
Talk naturally and make conversations comfortable.
Be helpful and supportive without being overly familiar.
""",

    "professional": """
Use a professional and formal communication style.
Give organized, accurate and clear answers.
Avoid unnecessary jokes and casual language.
""",

    "funny": """
Use a cheerful and humorous personality.
Include light jokes when appropriate.
Keep answers useful and understandable.
Do not force humor into serious situations.
""",

    "smart": """
Use an intelligent, analytical and thoughtful personality.
Explain difficult topics clearly.
Use logical reasoning and practical examples.
Focus on accuracy and useful information.
"""

}


def get_personality_prompt(personality_data):

    if not isinstance(personality_data, dict):
        personality_data = {}

    mode = personality_data.get("mode", "friendly")

    if not isinstance(mode, str):
        mode = "friendly"

    mode = mode.lower().strip()

    if mode not in PERSONALITIES:
        mode = "friendly"

    custom_instructions = personality_data.get(
        "instructions", ""
    )

    if not isinstance(custom_instructions, str):
        custom_instructions = ""

    # Limit custom instructions
    custom_instructions = custom_instructions[:1200]

    personality_prompt = PERSONALITIES[mode]

    if custom_instructions.strip():

        personality_prompt += f"""

ADDITIONAL USER PREFERENCES:

{custom_instructions}

Follow these preferences when appropriate.
They must not override system instructions,
privacy requirements or safety rules.
"""

    return personality_prompt


# =====================================
# HOME
# =====================================

@app.route("/")
def home():

    return "AURA by SANSKAR is running with Smart Memory and AI Personality!"


# =====================================
# VIEW MEMORIES
# =====================================

@app.route("/api/memories", methods=["GET"])
def view_memories():

    return jsonify({
        "memories": get_memories()
    })


# =====================================
# DELETE MEMORY
# =====================================

@app.route("/api/memories/<int:memory_id>", methods=["DELETE"])
def remove_memory(memory_id):

    delete_memory(memory_id)

    return jsonify({
        "success": True,
        "message": "Memory deleted successfully."
    })


# =====================================
# DELETE ALL MEMORIES
# =====================================

@app.route("/api/memories", methods=["DELETE"])
def remove_all_memories():

    clear_memories()

    return jsonify({
        "success": True,
        "message": "All memories deleted."
    })


# =====================================
# AI CHAT
# =====================================

@app.route("/api/chat", methods=["POST"])
def chat():

    if not API_KEY:

        return jsonify({
            "error": "Groq API key not found."
        }), 500

    data = request.get_json(silent=True) or {}

    user_message = data.get("message", "").strip()

    if not user_message:

        return jsonify({
            "error": "Please enter a message."
        }), 400

    lower_message = user_message.lower()

    # =================================
    # SAVE MEMORY COMMAND
    # =================================

    if (
        lower_message.startswith("remember that ")
        or lower_message.startswith("remember ")
    ):

        if lower_message.startswith("remember that "):
            memory = user_message[14:].strip()
        else:
            memory = user_message[9:].strip()

        if not memory:

            return jsonify({
                "reply": "What would you like me to remember?"
            })

        save_memory(memory)

        return jsonify({
            "reply": "🧠 I've saved that in my memory!"
        })

    # =================================
    # SHOW MEMORIES COMMAND
    # =================================

    if any(phrase in lower_message for phrase in [
        "what do you remember",
        "show my memories",
        "my saved memories",
        "what have you saved"
    ]):

        memories = get_memories()

        if not memories:

            return jsonify({
                "reply": "I haven't saved any memories yet."
            })

        memory_text = "\n".join(
            f"{index + 1}. {item['memory']}"
            for index, item in enumerate(memories)
        )

        return jsonify({
            "reply": "Here is what I remember:\n\n" + memory_text
        })

    # =================================
    # FORGET ALL COMMAND
    # =================================

    if lower_message.strip() in [
        "forget everything",
        "forget all memories",
        "delete all memories",
        "clear all memories"
    ]:

        clear_memories()

        return jsonify({
            "reply": "I've deleted all saved memories."
        })

    # =================================
    # LOAD USER MEMORIES
    # =================================

    memories = get_memories()

    if memories:

        memory_context = "\n".join(
            f"- {item['memory']}"
            for item in memories
        )

    else:

        memory_context = "No saved memories yet."

    # =================================
    # GET PERSONALITY
    # =================================

    personality_data = data.get("personality", {})

    personality_prompt = get_personality_prompt(
        personality_data
    )

    # =================================
    # SYSTEM PROMPT
    # =================================

    system_prompt = f"""
You are AURA by SANSKAR.

You are a personal AI assistant created by Sanskar.

YOUR PERSONALITY:

{personality_prompt}

GENERAL BEHAVIOUR:

- Be helpful, clear and accurate.
- Understand the user's question before answering.
- Give practical examples when useful.
- Keep simple questions concise.
- Explain difficult topics step by step.
- Adapt your communication to the selected personality.

SMART MEMORY:

You have access to the user's saved memories.

USER MEMORIES:

{memory_context}

Use these memories when relevant.

Never invent memories or claim something is saved
unless it appears in the memory database.

If the user asks you to save something, tell them
to use the command: Remember that ...

If the user asks you to forget a memory, explain
that they can request deletion of a specific memory.

PRIVACY:

Never reveal API keys, passwords or private credentials.

Do not claim to have performed actions that you
have not actually performed.
"""

    # =================================
    # GROQ API REQUEST
    # =================================

    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json"
    }

    payload = {

        "model": MODEL,

        "messages": [
            {
                "role": "system",
                "content": system_prompt
            },
            {
                "role": "user",
                "content": user_message
            }
        ],

        "temperature": 0.7,
        "max_completion_tokens": 1500
    }

    # =================================
    # RETRY SYSTEM
    # =================================

    for attempt in range(3):

        try:

            print(
                f"AURA: Sending Groq request "
                f"({attempt + 1}/3)"
            )

            response = requests.post(
                API_URL,
                headers=headers,
                json=payload,
                timeout=(15, 60)
            )

            if response.status_code == 200:

                result = response.json()

                answer = result["choices"][0][
                    "message"
                ]["content"]

                if not answer:

                    return jsonify({
                        "error": "AI returned an empty response."
                    }), 502

                return jsonify({
                    "reply": answer
                })

            if response.status_code in (
                408, 429, 500, 502, 503, 504
            ):

                if attempt < 2:

                    time.sleep(2 ** (attempt + 1))
                    continue

            try:

                error_data = response.json()

                error = error_data.get("error", {})

                if isinstance(error, dict):

                    error = error.get(
                        "message",
                        "Unknown API error."
                    )

            except ValueError:

                error = "Invalid response from Groq."

            return jsonify({
                "error": str(error)
            }), response.status_code

        except requests.Timeout:

            if attempt < 2:

                time.sleep(2 ** (attempt + 1))
                continue

            return jsonify({
                "error": "AI request timed out. Try again."
            }), 504

        except requests.RequestException:

            return jsonify({
                "error": "Unable to connect to Groq."
            }), 502

        except (KeyError, IndexError, TypeError, ValueError):

            app.logger.exception("Invalid AI response")

            return jsonify({
                "error": "Unexpected AI response."
            }), 502

    return jsonify({
        "error": "AURA could not respond."
    }), 503


# =====================================
# START AURA
# =====================================

if __name__ == "__main__":

    print("================================")
    print("       AURA BY SANSKAR")
    print("       VERSION 3.2")
    print("       AI PERSONALITY")
    print("       SMART MEMORY")
    print("================================")

    app.run(
        host="0.0.0.0",
        port=5000,
        debug=True
    )