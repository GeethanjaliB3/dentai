import os, uuid
from flask import Flask, render_template, request, redirect, url_for, session, jsonify
from werkzeug.utils import secure_filename
import google.generativeai as genai
from model import load_model, predict

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "dentai-secret-2024")

UPLOAD_FOLDER = "static/uploads"
ALLOWED_EXT   = {"png", "jpg", "jpeg", "bmp", "tiff", "webp"}
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER

USERS = {os.environ.get("APP_USER", "dentist"): os.environ.get("APP_PASS", "dental123")}

print("Loading DentAI model...")
MODEL = load_model("best_model.pth")
print("Model loaded ✅")

GEMINI_KEY = os.environ.get("GEMINI_API_KEY", "")
if GEMINI_KEY:
    genai.configure(api_key=GEMINI_KEY)
    gemini_model = genai.GenerativeModel("gemini-1.5-flash")
else:
    gemini_model = None

def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXT

@app.route("/", methods=["GET"])
def home():
    if "user" not in session:
        return redirect(url_for("login"))
    return render_template("index.html", user=session["user"])

@app.route("/login", methods=["GET", "POST"])
def login():
    error = None
    if request.method == "POST":
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "").strip()
        if USERS.get(username) == password:
            session["user"] = username
            return redirect(url_for("home"))
        error = "Invalid username or password."
    return render_template("login.html", error=error)

@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))

@app.route("/predict", methods=["POST"])
def predict_route():
    if "user" not in session:
        return jsonify({"error": "Unauthorized"}), 401
    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400
    file = request.files["file"]
    if file.filename == "" or not allowed_file(file.filename):
        return jsonify({"error": "Invalid file type"}), 400
    filename = f"{uuid.uuid4().hex}_{secure_filename(file.filename)}"
    filepath = os.path.join(app.config["UPLOAD_FOLDER"], filename)
    file.save(filepath)
    try:
        result = predict(MODEL, filepath)
        result["image_url"] = "/" + filepath.replace("\\", "/")
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/chat", methods=["POST"])
def chat():
    if "user" not in session:
        return jsonify({"error": "Unauthorized"}), 401
    if not gemini_model:
        return jsonify({"reply": "⚠️ Gemini API key not configured."})
    data     = request.get_json()
    user_msg = data.get("message", "")
    context  = data.get("context", {})
    system_ctx = f"""You are DentAI Assistant, an expert AI dental advisor.
Patient X-ray result: Diagnosis={context.get('prediction','Unknown')}, Damage={context.get('damage_pct','N/A')}%, Severity={context.get('severity','N/A')}.
Answer clearly and helpfully. Always recommend professional consultation. Keep responses to 2-4 sentences."""
    try:
        response = gemini_model.generate_content(f"{system_ctx}\n\nUser: {user_msg}")
        return jsonify({"reply": response.text})
    except Exception as e:
        return jsonify({"reply": f"Error: {str(e)}"})

if __name__ == "__main__":
    app.run(debug=False, host="0.0.0.0", port=7860)
