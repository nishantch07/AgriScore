import os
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