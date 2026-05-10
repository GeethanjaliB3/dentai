import torch
import torch.nn as nn
from torchvision import transforms, models
from PIL import Image

class SimCLREncoder(nn.Module):
    def __init__(self):
        super().__init__()
        resnet = models.resnet18(weights=None)
        self.encoder = nn.Sequential(*list(resnet.children())[:-1])
    def forward(self, x):
        return self.encoder(x)

class SSLModel(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = SimCLREncoder()

class FinetuneModel(nn.Module):
    def __init__(self, ssl_model, num_classes=2):
        super().__init__()
        self.encoder = ssl_model.encoder
        for param in self.encoder.parameters():
            param.requires_grad = False
        self.classifier = nn.Sequential(
            nn.Linear(512, 256), nn.BatchNorm1d(256), nn.ReLU(), nn.Dropout(0.6),
            nn.Linear(256, 128), nn.BatchNorm1d(128), nn.ReLU(), nn.Dropout(0.5),
            nn.Linear(128, num_classes)
        )
    def forward(self, x):
        features = self.encoder(x)
        features = features.view(features.size(0), -1)
        return self.classifier(features)

def load_model(model_path="best_model.pth"):
    ssl_model = SSLModel()
    model = FinetuneModel(ssl_model, num_classes=2)
    state = torch.load(model_path, map_location="cpu")
    model.load_state_dict(state)
    model.eval()
    return model

transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.Grayscale(num_output_channels=3),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])
])

CLASS_NAMES = ["Normal", "Caries"]

def predict(model, image_path):
    img = Image.open(image_path).convert("RGB")
    tensor = transform(img).unsqueeze(0)
    with torch.no_grad():
        logits = model(tensor)
        probs  = torch.softmax(logits, dim=1)[0]
    caries_prob = float(probs[1])
    normal_prob = float(probs[0])
    predicted   = CLASS_NAMES[int(probs.argmax())]
    damage_pct  = round(caries_prob * 100, 1)
    if damage_pct < 30:
        severity = "Low"
    elif damage_pct < 60:
        severity = "Moderate"
    else:
        severity = "High"
    if predicted == "Normal":
        advice = "✅ No caries detected. Maintain good oral hygiene and visit your dentist every 6 months."
        visit_urgency = "Routine"
    elif severity == "Low":
        advice = "⚠️ Early signs of caries detected. Schedule a dental visit within 4-6 weeks."
        visit_urgency = "Soon (4-6 weeks)"
    elif severity == "Moderate":
        advice = "🔶 Moderate caries detected. Please visit your dentist within 1-2 weeks."
        visit_urgency = "Within 2 weeks"
    else:
        advice = "🚨 Severe caries detected. Please see a dentist IMMEDIATELY."
        visit_urgency = "URGENT - See dentist today"
    return {
        "prediction": predicted, "damage_pct": damage_pct,
        "severity": severity, "advice": advice,
        "visit_urgency": visit_urgency,
        "caries_prob": round(caries_prob * 100, 1),
        "normal_prob": round(normal_prob * 100, 1),
    }
