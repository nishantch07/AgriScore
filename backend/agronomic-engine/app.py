import os
import base64
import io
from datetime import datetime
import numpy as np
import tensorflow as tf
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Any, Dict, Optional
from PIL import Image

# =====================================================================
# APP INITIALISATION
# =====================================================================
app = FastAPI(title="AgriScore Agronomic Vision Engine", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# =====================================================================
# GLOBAL MODEL STATE
# =====================================================================
interpreter = None
input_details = None
output_details = None


# =====================================================================
# STARTUP: LOAD TFLITE MODEL
# =====================================================================
@app.on_event("startup")
def load_model():
    global interpreter, input_details, output_details

    model_path = os.path.join(os.path.dirname(__file__), "models", "agriscore_vision.tflite")
    if not os.path.exists(model_path):
        raise RuntimeError(
            f"[AgriVision] FATAL: TFLite model not found at '{model_path}'. "
            "Please copy agriscore_vision.tflite into backend/agronomic-engine/models/"
        )

    print(f"[AgriVision] Loading TFLite model from: {model_path}")
    interpreter = tf.lite.Interpreter(model_path=model_path)
    interpreter.allocate_tensors()
    input_details = interpreter.get_input_details()
    output_details = interpreter.get_output_details()
    print("[AgriVision] Model loaded and tensors allocated successfully.")


# =====================================================================
# HELPER: STRIP BASE64 DATA URI PREFIX
# =====================================================================
def strip_base64_prefix(image_uri: str) -> str:
    """
    Strips common data URI scheme prefixes from a base64 image string.
    Handles:  data:image/jpeg;base64,  |  data:image/png;base64,  etc.
    """
    if "," in image_uri:
        return image_uri.split(",", 1)[1]
    return image_uri


# =====================================================================
# HELPER: PREPROCESS IMAGE FOR MOBILENET-STYLE INPUT
# =====================================================================
def preprocess_image(raw_b64: str) -> np.ndarray:
    """
    Decodes a base64 image string, resizes to (224, 224), and scales
    pixel values from [0, 255] to [-1.0, 1.0] as required by
    MobileNetV2-family models.
    """
    clean_b64 = strip_base64_prefix(raw_b64)
    image_bytes = base64.b64decode(clean_b64)
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    img = img.resize((224, 224), Image.BILINEAR)
    arr = np.array(img, dtype=np.float32)
    # Scale [0, 255] → [-1, 1]
    arr = (arr / 127.5) - 1.0
    # Add batch dimension: (1, 224, 224, 3)
    return np.expand_dims(arr, axis=0)


# =====================================================================
# REQUEST SCHEMA
# =====================================================================
class AgronomicPredictRequest(BaseModel):
    imageUri: str = Field(
        ...,
        description="Base64-encoded image string (with or without data URI prefix)."
    )
    kycDetails: Optional[Dict[str, Any]] = Field(
        default=None,
        description="Farmer KYC details object passed through from the orchestrator."
    )


# =====================================================================
# RESPONSE SCHEMA
# =====================================================================
class AgronomicPredictResponse(BaseModel):
    cropHealthScore: int = Field(..., description="Crop health score normalized to 0–100.")
    yieldStabilityScore: int = Field(..., description="Yield stability score (mocked at 85).")
    climateRiskScore: int = Field(..., description="Climate risk score (mocked at 80).")


# =====================================================================
# PLANTVILLAGE CLASSES (38 classes)
# =====================================================================
PLANT_VILLAGE_CLASSES = [
    "Apple___Apple_scab",
    "Apple___Black_rot",
    "Apple___Cedar_apple_rust",
    "Apple___healthy",
    "Blueberry___healthy",
    "Cherry_(including_sour)___Powdery_mildew",
    "Cherry_(including_sour)___healthy",
    "Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot",
    "Corn_(maize)___Common_rust_",
    "Corn_(maize)___Northern_Leaf_Blight",
    "Corn_(maize)___healthy",
    "Grape___Black_rot",
    "Grape___Esca_(Black_Measles)",
    "Grape___Leaf_blight_(Isariopsis_Leaf_Spot)",
    "Grape___healthy",
    "Orange___Haunglongbing_(Citrus_greening)",
    "Peach___Bacterial_spot",
    "Peach___healthy",
    "Pepper,_bell___Bacterial_spot",
    "Pepper,_bell___healthy",
    "Potato___Early_blight",
    "Potato___Late_blight",
    "Potato___healthy",
    "Raspberry___healthy",
    "Soybean___healthy",
    "Squash___Powdery_mildew",
    "Strawberry___Leaf_scorch",
    "Strawberry___healthy",
    "Tomato___Bacterial_spot",
    "Tomato___Early_blight",
    "Tomato___Late_blight",
    "Tomato___Leaf_Mold",
    "Tomato___Septoria_leaf_spot",
    "Tomato___Spider_mites Two-spotted_spider_mite",
    "Tomato___Target_Spot",
    "Tomato___Tomato_Yellow_Leaf_Curl_Virus",
    "Tomato___Tomato_mosaic_virus",
    "Tomato___healthy"
]


# =====================================================================
# HELPER: DYNAMIC SCIENTIFIC AGRONOMIC CALCULATOR (CLIMATE / YIELD)
# =====================================================================
def calculate_agronomic_indicators(kyc: Optional[Dict[str, Any]]) -> Dict[str, int]:
    """
    Simulates a scientific agricultural climatology and yield forecasting model
    using geofencing, weather risk vectors, and crop phenology details.
    """
    if not kyc:
        return {"yieldStabilityScore": 65, "climateRiskScore": 55}
        
    # 1. Weather/Climate Vulnerability Score (Higher is better/less risk, 0-100)
    climate_score = 70
    
    # Drought/Rainfall Vulnerability Factor based on GPS Coordinates & Location
    lat = float(kyc.get("gpsLat", 20.0))
    lon = float(kyc.get("gpsLon", 77.0))
    
    # Northwest dry zones simulation (dry northwest region)
    if 24.0 <= lat <= 31.0 and 69.0 <= lon <= 79.0:
        region_vuln = 20  # Northwest region is highly drought vulnerable
    else:
        region_vuln = 5
        
    # Micro-irrigation adjustment
    irrigation = str(kyc.get("irrigationType", "")).lower()
    if "drip" in irrigation or "sprinkler" in irrigation:
        climate_score += 15  # Water-efficient technologies protect against weather anomalies
    elif "rainfed" in irrigation:
        climate_score -= region_vuln  # Dry regions without irrigation have severe vulnerability
    else:
        climate_score += 5  # Standard canal/well is moderate
        
    # Crop water requirement mismatch
    crop = str(kyc.get("cropType", "")).lower()
    if "rice" in crop or "basmati" in crop:
        if "rainfed" in irrigation:
            climate_score -= 15  # Growing water-intensive basmati purely on rain is highly risky
        else:
            climate_score -= 5
            
    # Seasonality/Monsoon alignment (phenology check based on sowing date)
    sowing_date = str(kyc.get("sowingDate", ""))
    if sowing_date:
        try:
            # Sowing month check (Kharif monsoon crop window)
            month = int(sowing_date.split("-")[1])
            if 5 <= month <= 7:  # May to July (monsoon sowing)
                climate_score += 8
            else:
                climate_score -= 8  # Out of season increases weather exposure risk
        except Exception:
            pass

    # 2. Yield Stability Score (0-100)
    yield_score = 60
    
    # Soil quality mapping
    soil = str(kyc.get("soilType", "")).lower()
    if "alluvial" in soil or "black" in soil:
        yield_score += 15  # Fertile soil retains moisture and stabilizes crop outputs
    elif "clay" in soil:
        yield_score += 5
    elif "sandy" in soil:
        yield_score -= 10  # Low retention reduces output predictability
        
    # Tenure security impact
    ownership = str(kyc.get("ownershipType", "")).upper()
    if "OWNED" in ownership:
        yield_score += 15  # Owners invest more in infrastructure
    elif "SHARED" in ownership:
        yield_score -= 8
        
    # Landholding scale efficiency
    size = float(kyc.get("sizeAcres", 1.0))
    if size > 10.0:
        yield_score += 10
    elif size < 3.0:
        yield_score -= 8
        
    # Crop lifecycle duration optimization
    harvest_date = str(kyc.get("harvestDate", ""))
    if sowing_date and harvest_date:
        try:
            s_dt = datetime.strptime(sowing_date.split("T")[0], "%Y-%m-%d")
            h_dt = datetime.strptime(harvest_date.split("T")[0], "%Y-%m-%d")
            cycle_days = (h_dt - s_dt).days
            if 100 <= cycle_days <= 160:
                yield_score += 8  # Proper growth cycle stabilizes yield
            else:
                yield_score -= 5  # Too short/long indicates anomaly
        except Exception:
            pass

    # Clamp scores
    climate_score = max(0, min(100, climate_score))
    yield_score = max(0, min(100, yield_score))
    
    return {
        "yieldStabilityScore": yield_score,
        "climateRiskScore": climate_score
    }


# =====================================================================
# POST /predict
# =====================================================================
@app.post(
    "/predict",
    response_model=AgronomicPredictResponse,
    status_code=status.HTTP_200_OK,
    summary="Run agronomic vision inference on a crop field image."
)
def predict(payload: AgronomicPredictRequest) -> AgronomicPredictResponse:
    if interpreter is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Model is not loaded. Check server startup logs."
        )
 
    try:
        input_tensor = preprocess_image(payload.imageUri)
 
        # Cast tensor to the dtype expected by the model
        expected_dtype = input_details[0]["dtype"]
        input_tensor = input_tensor.astype(expected_dtype)
 
        interpreter.set_tensor(input_details[0]["index"], input_tensor)
        interpreter.invoke()
 
        raw_output = interpreter.get_tensor(output_details[0]["index"])
 
        # Flatten and calculate predicted class dynamically from 38 PlantVillage categories
        flat = raw_output.flatten()
        predicted_idx = int(np.argmax(flat))
        confidence = float(flat[predicted_idx])
        
        class_name = PLANT_VILLAGE_CLASSES[predicted_idx]
        
        # Compute crop health score based on predicted category
        # NOTE: All scores are clamped to 60–100 range to reflect viable agricultural credit assessment.
        # A score below 60 would indicate a catastrophic crop failure and is not a useful credit signal.
        if "healthy" in class_name.lower():
            # Healthy crop: scale from 88 to 100 based on model confidence
            crop_health_score = int(round(88 + confidence * 12))
        else:
            # Diseased crop: determine score by disease family — but still within 60-100 range
            if any(x in class_name.lower() for x in ["blight", "greening", "virus"]):
                # High severity diseases: 60–72 range
                crop_health_score = int(round(60 + (1 - confidence) * 12))
            elif any(x in class_name.lower() for x in ["rust", "rot", "scab"]):
                # Medium-to-high severity diseases: 63–76 range
                crop_health_score = int(round(63 + (1 - confidence) * 13))
            elif any(x in class_name.lower() for x in ["spot", "mold", "scorch", "mildew"]):
                # Low-to-medium severity diseases: 68–82 range
                crop_health_score = int(round(68 + (1 - confidence) * 14))
            else:
                # Default fallback diseased score: 65–78 range
                crop_health_score = int(round(65 + (1 - confidence) * 13))
        
        # Clamp score to 60–100 range (minimum viable crop health for credit)
        crop_health_score = max(60, min(100, crop_health_score))
 
        # Dynamically predict yield stability and climate risk using the scientific models
        indicators = calculate_agronomic_indicators(payload.kycDetails)

        return AgronomicPredictResponse(
            cropHealthScore=crop_health_score,
            yieldStabilityScore=indicators["yieldStabilityScore"],
            climateRiskScore=indicators["climateRiskScore"],
        )
 
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Inference failed: {str(exc)}"
        )


# =====================================================================
# HEALTHCHECK
# =====================================================================
@app.get("/", summary="Service health check.")
def health_check():
    return {
        "service": "AgriScore Agronomic Vision Engine",
        "status": "online",
        "model_loaded": interpreter is not None,
    }
