# AgriScore Backend Models

## agronomic-engine models/

Place the following file here:

- `agriscore_vision.tflite`  ← your trained crop vision model

The `app.py` server loads it at startup via:

    model_path = os.path.join(os.path.dirname(__file__), "models", "agriscore_vision.tflite")

## financial-engine models/

After running `build_financial_engine.py` the following will be generated here automatically:

- `financial_scorecard.tflite`
- `scaler.pkl`
