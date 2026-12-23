import os
import shutil
import numpy as np
import pandas as pd
import joblib
import kagglehub
import tensorflow as tf
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score

# =====================================================================
# 1. DIRECTORY BLUEPRINT SETUP
# =====================================================================
BASE_DIR = "backend/financial-engine"
MODELS_DIR = os.path.join(BASE_DIR, "models")
DATA_DIR = "dataset"

os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(DATA_DIR, exist_ok=True)

# =====================================================================
# 2. DATA ACQUISITION & PREPROCESSING PIPELINE
# =====================================================================
def download_and_clean_data():
    target_csv = os.path.join(DATA_DIR, "german_credit_data.csv")
    if not os.path.exists(target_csv):
        print("[+] Fetching German Credit dataset via KaggleHub...")
        downloaded_path = kagglehub.dataset_download("uciml/german-credit")
        src_file = os.path.join(downloaded_path, "german_credit_data.csv")
        shutil.copy(src_file, target_csv)

    df = pd.read_csv(target_csv)
    df = df.rename(columns={'Credit amount': 'outstandingDebt', 'Age': 'farmSizeAcres', 'Housing': 'ownershipType'})

    # Synthesize fields to align perfectly with your specialized AgriScore parameters
    np.random.seed(42)
    df['annualIncome'] = df['outstandingDebt'] * np.random.uniform(1.8, 5.0, len(df))
    df['farmSizeAcres'] = np.clip(df['farmSizeAcres'] / 4.5, 1.0, 25.0)
    df['ownershipType'] = df['ownershipType'].fillna('own').str.upper()

    # Map ownership strings straight to steady index numbers
    ownership_mapping = {'OWN': 1, 'RENT': 2, 'FREE': 0}
    df['ownershipType'] = df['ownershipType'].map(ownership_mapping).fillna(0)

    # Inject default patterns matching excessive leverage conditions
    df['Creditability'] = 1
    high_risk = (df['outstandingDebt'] > df['annualIncome'] * 0.4) | (df['Saving accounts'] == 'little')
    df.loc[df[high_risk].sample(frac=0.45, random_state=42).index, 'Creditability'] = 0

    # Handle Feature Engineering Math Matrix transformations
    df['DTI'] = df['outstandingDebt'] / (df['annualIncome'] + 1.0)
    df['Debt_Burden_Pct'] = (df['outstandingDebt'] * 0.12) / (df['annualIncome'] + 1.0)
    df['Asset_Strength'] = df['farmSizeAcres'] * 50000.0

    stability_weights = {1: 1.0, 0: 0.7, 2: 0.5}
    df['Ownership_Stability_Weight'] = df['ownershipType'].map(stability_weights)
    df['Income_Stability_Index'] = (df['annualIncome'] / (df['outstandingDebt'] + 1.0)) * df['Ownership_Stability_Weight']
    df['Ownership_Risk_Score'] = df['ownershipType'].map({1: 20, 0: 50, 2: 80})

    features = ['annualIncome', 'outstandingDebt', 'farmSizeAcres', 'ownershipType', 'DTI', 'Debt_Burden_Pct', 'Asset_Strength', 'Income_Stability_Index', 'Ownership_Risk_Score']
    return df[features], df['Creditability'].values.astype(np.float32)

# =====================================================================
# 3. Keras DEEP LEARNING MODEL COMPILATION & TFLITE GENERATION
# =====================================================================
print("[+] Processing features and preparing dataset partitions...")
X, y = download_and_clean_data()
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

scaler = StandardScaler()
X_train_scaled = scaler.fit_transform(X_train)
X_test_scaled = scaler.transform(X_test)

# Persist the scalar matrix transformer array directly to models/
joblib.dump(scaler, os.path.join(MODELS_DIR, "scaler.pkl"))

print("[+] Compiling Deep Neural Network architecture layers...")
model = tf.keras.Sequential([
    tf.keras.layers.Input(shape=(X_train_scaled.shape[1],)),
    tf.keras.layers.Dense(32, activation='relu'),
    tf.keras.layers.Dropout(0.2),
    tf.keras.layers.Dense(16, activation='relu'),
    tf.keras.layers.Dense(1, activation='sigmoid')
])

model.compile(optimizer='adam', loss='binary_crossentropy', metrics=['accuracy'])
model.fit(X_train_scaled, y_train, epochs=35, batch_size=16, verbose=0)

# Evaluate network stats
probs = model.predict(X_test_scaled).flatten()
preds = (probs >= 0.5).astype(int)
print(f"\n[=] MODEL TEST PERFORMANCE DIAGNOSTICS [=]")
print(f" Accuracy:  {accuracy_score(y_test, preds):.4f} | Precision: {precision_score(y_test, preds):.4f}")
print(f" Recall:    {recall_score(y_test, preds):.4f} | F1 Score:  {f1_score(y_test, preds):.4f}")

print("\n[+] Exporting target deployment binary to 'financial_scorecard.tflite'...")
converter = tf.lite.TFLiteConverter.from_keras_model(model)
tflite_model = converter.convert()

tflite_path = os.path.join(MODELS_DIR, "financial_scorecard.tflite")
with open(tflite_path, "wb") as f:
    f.write(tflite_model)
print(f"[✓] TFLite saved: {tflite_path}")

# =====================================================================
# 4. WRITE THE PRODUCTION app.py FOR THE FINANCIAL ENGINE
# =====================================================================
print("\n[+] Creating production app.py entry point...")

app_code = """import os
import numpy as np
import pandas as pd
import joblib
import tensorflow as tf
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

app = FastAPI(title="AgriScore Financial Engine Gateway")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Operational context caching layers
scaler = None
interpreter = None
input_details = None
output_details = None

@app.on_event("startup")
def bootstrap_tflite_runtime():
    global scaler, interpreter, input_details, output_details
    models_dir = os.path.join(os.path.dirname(__file__), "models")

    scaler = joblib.load(os.path.join(models_dir, "scaler.pkl"))
    tflite_path = os.path.join(models_dir, "financial_scorecard.tflite")

    interpreter = tf.lite.Interpreter(model_path=tflite_path)
    interpreter.allocate_tensors()
    input_details = interpreter.get_input_details()
    output_details = interpreter.get_output_details()
    print("[Financial Engine] Model and scaler loaded successfully.")

class FinancialInputSchema(BaseModel):
    farmerId: str = Field(..., examples=["FARM-9982"])
    annualIncome: float = Field(..., examples=[450000.0])
    existingLoans: bool = Field(..., examples=[True])
    outstandingDebt: float = Field(..., examples=[120000.0])
    farmSizeAcres: float = Field(..., examples=[5.5])
    ownershipType: str = Field(..., examples=["OWNED"])
    bankName: str = Field(..., examples=["HDFC"])

    @field_validator('annualIncome')
    def check_income(cls, v):
        if v <= 0: raise ValueError("Annual income must be greater than zero.")
        return v

    @field_validator('outstandingDebt')
    def check_debt(cls, v):
        if v < 0: raise ValueError("Outstanding debt cannot be negative.")
        return v

@app.post("/predict", status_code=status.HTTP_200_OK)
def process_credit_scorecard(payload: FinancialInputSchema):
    try:
        raw_ownership = str(payload.ownershipType).upper().strip()
        if 'OWN' in raw_ownership:
            clean_ownership, encoded_ownership = 'OWN', 1.0
        elif 'RENT' in raw_ownership or 'LEASE' in raw_ownership or 'SHARED' in raw_ownership:
            clean_ownership, encoded_ownership = 'RENT', 2.0
        else:
            clean_ownership, encoded_ownership = 'FREE', 0.0

        df = pd.DataFrame([{
            'annualIncome': float(payload.annualIncome),
            'outstandingDebt': float(payload.outstandingDebt),
            'farmSizeAcres': float(payload.farmSizeAcres),
            'ownershipType': encoded_ownership
        }])

        df['DTI'] = df['outstandingDebt'] / (df['annualIncome'] + 1.0)
        df['Debt_Burden_Pct'] = (df['outstandingDebt'] * 0.12) / (df['annualIncome'] + 1.0)
        df['Asset_Strength'] = df['farmSizeAcres'] * 50000.0

        stability_weights = {'OWN': 1.0, 'FREE': 0.7, 'RENT': 0.5}
        df['Ownership_Stability_Weight'] = stability_weights[clean_ownership]
        df['Income_Stability_Index'] = (df['annualIncome'] / (df['outstandingDebt'] + 1.0)) * df['Ownership_Stability_Weight']
        df['Ownership_Risk_Score'] = {'OWN': 20, 'FREE': 50, 'RENT': 80}[clean_ownership]

        scaled_features = scaler.transform(df).astype(np.float32)
        interpreter.set_tensor(input_details[0]['index'], scaled_features)
        interpreter.invoke()

        prob_repayable = interpreter.get_tensor(output_details[0]['index'])[0][0]
        raw_score = int(np.round(prob_repayable * 100))

        if df['DTI'].values[0] > 0.65:
            raw_score = min(raw_score, 35)

        if raw_score <= 40:
            tier, hint = "HIGH RISK", "High leverage detected. Minimize outstanding debts."
        elif raw_score <= 70:
            tier, hint = "MEDIUM RISK", "Moderate financial balance. Paying down existing loans can optimize your standing."
        else:
            tier, hint = "LOW RISK", "Excellent financial profile. Ready to support low-interest capitalization lines."

        return {
            "financialCapabilityScore": raw_score,
            "riskTier": tier,
            "improvementHint": hint
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/")
def health_check():
    return {"service": "AgriScore Financial Engine Gateway", "status": "online"}
"""

with open(os.path.join(BASE_DIR, "app.py"), "w") as f:
    f.write(app_code.strip())

# Generate requirements.txt
with open(os.path.join(BASE_DIR, "requirements.txt"), "w") as f:
    f.write("fastapi\nuvicorn\npandas\nnumpy\nscikit-learn\njoblib\ntensorflow\npydantic\n")

print(f"\n[✓] All done! Financial engine written to '{BASE_DIR}/'")
print(f"[✓] Run it with: uvicorn app:app --host 0.0.0.0 --port 5002")
print(f"    (from inside the '{BASE_DIR}/' directory)")
