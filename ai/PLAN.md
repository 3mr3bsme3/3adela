# خطة بناء وتدريب موديل كشف الأكواد المولدة بالذكاء الاصطناعي (`3adela AI Fair-Play`)

> **الهدف:** بناء وتدريب موديل Machine Learning محلياً (`ai/`) يميز بين الكود البشري (**Human**) والكود المولد بالذكاء الاصطناعي (**AI**) باستخدام داتا سيت **[CoDET-M4](https://huggingface.co/datasets/DaniilOr/CoDET-M4)** كاملة (~500,552 صف)، مع تطبيق معايير منع الـ Overfitting و Data Leakage، وحفظ الموديل المتدرب ليكون جاهزاً للنقل إلى **AWS SageMaker** في المرحلة التالية.
>
> **رابط الداتا سيت (Hugging Face):** https://huggingface.co/datasets/DaniilOr/CoDET-M4

---

## 1. هيكل المجلد الجديد (`ai/`)

```text
ai/
├── PLAN.md                         # خطة العمل (هذا الملف)
├── requirements.txt                # المكتبات المطلوبة محلياً
├── data/
│   ├── raw/                        # الداتا الأصلية المحملة من Hugging Face (Parquet)
│   └── processed/                  # الداتا النظيفة والمقسمة (train / val / test)
├── scripts/
│   ├── download_data.py            # تحميل الداتا سيت كاملة (DaniilOr/CoDET-M4)
│   └── predict_local.py            # سكريبت اختبار الموديل المتدرب على أمثلة حقيقية
├── notebooks/
│   └── train_codet_m4.ipynb        # النوتبوك الكاملة (EDA + Features + Training + Evaluation)
└── models/
    ├── fairplay_pipeline.joblib    # البايبلاين الكامل المتدرب (Vectorizer + Features + Model)
    └── metrics.json                # نتائج التقييم (Accuracy, F1, ROC-AUC, Confusion Matrix)
```

---

## 2. مراحل الـ Pipeline بالتفصيل

### المرحلة 1: تجهيز البيئة وتحميل الداتا سيت كاملة
1. إنشاء بيئة Python معزولة (`ai/.venv`) وتثبيت المكتبات (`datasets`, `pandas`, `numpy`, `scikit-learn`, `xgboost`, `lightgbm`, `joblib`, `matplotlib`, `seaborn`, `jupyter`).
2. تشغيل `scripts/download_data.py` لتحميل داتا سيت **[DaniilOr/CoDET-M4](https://huggingface.co/datasets/DaniilOr/CoDET-M4)** كاملة (**500,552 صف**) من Hugging Face وحفظها محلياً بصيغة Parquet داخل `ai/data/raw/codet_m4.parquet` لسرعة القراءة وتوفير المساحة.

---

### المرحلة 2: التحليل الاستكشافي وتنظيف البيانات (EDA & Cleaning)
داخل `notebooks/train_codet_m4.ipynb`:
1. **فحص التوزيع العام:**
   - نسبة الفئات (`target`: `human` vs `ai/machine`) للتأكد من عدم وجود Class Imbalance حاد.
   - توزيع اللغات (`python`, `cpp`, `java`) والمصادر (`gh`, `cf` Codeforces، إلخ) والموديلات (`model`).
   - توزيع طول الأكواد (عدد الأحرف وعدد الأسطر).
2. **تنظيف البيانات (Data Cleaning):**
   - إزالة الصفوف الفارغة أو التي تحتوي على أكواد قصيرة جداً غير معبرة (مثلاً أقل من 20 حرفاً).
   - **إزالة التكرار (Deduplication):** حذف الأكواد المكررة بناءً على نص الكود قبل تقسيم الداتا نهائياً لمنع تسرب نفس الكود بين التدريب والاختبار.

---

### المرحلة 3: تقسيم البيانات ومنع الـ Overfitting و Data Leakage
هذه الخطوة أساسية لضمان أن الموديل يتعلم أنماط حقيقية ولا يحفظ الداتا:
1. **التقسيم السليم (Splitting):**
   - فحص عمود `split` الموجود في `CoDET-M4` أولاً؛ وإذا كان غير مكتمل أو غير متوازن، يتم عمل **Stratified Split** (مثلاً **80% Train** / **10% Validation** / **10% Test**) مع الحفاظ على نفس نسبة (`target` + `language`).
2. **منع تسريب البيانات (Zero Data Leakage):**
   - أي `TfidfVectorizer` أو `StandardScaler` يتم عمل `fit` له على الـ **Train Set فقط**، ثم `transform` على الـ Validation والـ Test.
   - عدم استخدام أي أعمدة غير متاحة وقت التشغيل الحقيقي في 3adela (مثل `model` أو `source` أو `split`).
3. **ضبط الـ Regularization و Early Stopping:**
   - في **XGBoost / LightGBM**: تفعيل `early_stopping_rounds` على الـ Validation Set، وتحديد `max_depth` معتدل (مثلاً 6–8)، واستخدام `subsample` (0.8) و `colsample_bytree` (0.8) و `reg_alpha` / `reg_lambda`.
   - في **Logistic Regression**: ضبط معامل الـ Regularization (`C`) ومقارنة الأداء.
4. **فحص الفجوة بين التدريب والاختبار:**
   - مقارنة نتائج `Train` مقابل `Validation` مقابل `Test` للتأكد من عدم وجود Overfitting (فجوة صغيرة ومقبولة).

---

### المرحلة 4: هندسة الخصائص (Feature Engineering)
لضمان أن الموديل يعمل محلياً وعلى SageMaker بنفس الكفاءة وبدون أي API خارجي:
1. **خصائص نصية (Text Features):**
   - `TfidfVectorizer` على الكود نفسه (Word n-grams `1..2` + Char/Subword patterns مضبوطة بـ `max_features` و `min_df` لتناسب الذاكرة وسرعة الـ Inference).
2. **خصائص هيكلية وأسلوبية (Stylometric Features) تُحسب برمجياً من الكود:**
   - طول الكود بالأحرف وعدد الأسطر.
   - متوسط طول السطر وأقصى طول سطر.
   - نسبة التعليقات (`#`, `//`, `/* */`) إلى إجمالي الأسطر (الذكاء الاصطناعي يميل لكتابة تعليقات منظمة أكثر).
   - نسبة المسافات الفارغة والـ Indentation.
   - نسبة الأسطر الفارغة وتكرار الكلمات المفتاحية والأقواس.

---

### المرحلة 5: التدريب والمقارنة والتقييم (Training & Evaluation)
1. **تدريب ومقارنة أكثر من نموذج:**
   - **Baseline:** `LogisticRegression` (سريع جداً مع TF-IDF ويمثل نقطة قياس أساسية).
   - **LightGBM Classifier:** سريع جداً على 500k صف وفعال مع الميزات المختلطة.
   - **XGBoost Classifier:** قوي ومعتمد مباشرة في SageMaker.
2. **مقاييس التقييم على الـ Test Set:**
   - `Accuracy`, `Precision`, `Recall`, `F1-Score`, `ROC-AUC`.
   - رسم **Confusion Matrix** و **ROC Curve**.
   - **تقييم مخصص لـ 3adela:** قياس أداء الموديل تحديداً على أكواد **C++** و **Python** وعلى عينات **Codeforces (`source == 'cf'`)** الموجودة في الـ Test Set.

---

### المرحلة 6: حفظ الموديل المتدرب واختباره محلياً
1. اختيار أفضل موديل وحفظه مع كامل خطوات التحويل في ملف واحد (`ai/models/fairplay_pipeline.joblib`) + حفظ النتائج في `ai/models/metrics.json`.
2. تجربة `scripts/predict_local.py` على أكواد حقيقية (أكواد كتبها بشر + أكواد مولدة بـ ChatGPT/Gemini) للتأكد من جودة التوقع قبل الانتقال لمرحلة **AWS (S3 -> SageMaker -> Lambda -> API Gateway + WAF)**.

---

## حالة التنفيذ
- [x] إنشاء هيكل `ai/` وتجهيز البيئة (`requirements.txt`).
- [x] تحميل داتا سيت `DaniilOr/CoDET-M4` كاملة محلياً.
- [x] كتابة وتشغيل النوتبوك (`EDA` -> `Cleaning` -> `Training` -> `Evaluation`).
- [x] حفظ الموديل المتدرب واختباره محلياً.
