FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN pip install --no-cache-dir \
    flask==3.1.0 \
    gunicorn==23.0.0 \
    joblib==1.6.0 \
    numpy==2.5.5 \
    scipy==1.18.1 \
    scikit-learn==1.10.0 \
    lightgbm==4.7.0

COPY ai/fairplay_features.py /app/fairplay_features.py
COPY ai/sagemaker/serve.py /app/serve.py

ENV PYTHONUNBUFFERED=TRUE
EXPOSE 8080

ENTRYPOINT ["gunicorn", "--bind", "0.0.0.0:8080", "--workers", "1", "--timeout", "120", "serve:app"]
