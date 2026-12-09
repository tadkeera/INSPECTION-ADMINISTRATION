# مصفوفة وحدات التقارير والمرشحات

**مصدر المصفوفة:** `src/features/reports/reportCatalog.ts` و`reportTypes.ts`، تحديث 2026-12-09. هذه المصفوفة تصف الوحدات المنفذة؛ لا تنشئ نطاقاً تنظيمياً أو حقولاً جديدة.

## الوحدات الثلاث عشرة

| الوحدة | ملف المرشحات | النطاق الثابت/الافتراضي | ملاحظة المصدر |
|---|---|---|---|
| النظرة التنفيذية | `executive` | جميع الأقسام افتراضياً؛ التاريخ غير محدد | مؤشرات سير العمل والتوزيعات والمصادر المسجلة. |
| التسجيل والشحن | `registration` | جميع الأقسام افتراضياً؛ التاريخ غير محدد | حقول المعاملات والأصناف والفواتير كما حُفظت. |
| التفتيش الميداني | `field-inspection` | جميع الأقسام افتراضياً؛ التاريخ غير محدد | نتائج الفحوص والختم والحرارة المسجلة، دون استنتاج مطابقة. |
| الوصول والمستودعات | `warehouse` | جميع الأقسام افتراضياً؛ التاريخ غير محدد | حسب سياق المستودع وقيم الاستلام والتخزين المسجلة. |
| العينات والمختبر/الفني | `laboratory` | جميع الأقسام افتراضياً؛ التاريخ غير محدد | عينات وحيازة ونتائج وتقييمات مرتبطة بمراجعها. |
| الإفراج والنقل المحلي | `release` | جميع الأقسام افتراضياً؛ التاريخ غير محدد | سجلات محلية غير رسمية؛ الحجب وفق قواعد المجال الحالية. |
| قسم الأدوية | `department` | نطاق ثابت `medicines` | حقول الأدوية فقط؛ لا مرشح قسم موحد يخلط الوحدات. |
| قسم المستلزمات الطبية | `department` | نطاق ثابت `medical_supplies` | حقول الأجهزة/المعايرة فقط عند وجودها. |
| قسم المواد الخام | `department` | نطاق ثابت `raw_materials` | مواد/سلائف/COA/أوزان وسياق الحجر حسب المصدر. |
| قسم المنظمات | `department` | نطاق ثابت `organizations` | حقول COTO/الإعفاء/خطة التوزيع وسياق المنظمة. |
| سجل التدقيق | `audit` | جميع الأقسام افتراضياً؛ التاريخ غير محدد | إجراءات وأحداث سجل التدقيق؛ لا هوية مستخدم. |
| سجل الاستيراد | `imports` | جميع الأقسام افتراضياً؛ التاريخ غير محدد | حالة وسجل العملية المخزّنة. |
| مصادر البيانات وسلامتها | لا يوجد | بلا مرشحات | مخزون الجداول والعلاقات اليتيمة/المراجع غير السليمة. |

## الحقول المتاحة حسب ملف المرشحات

جميع الملفات التي تدعم المرشحات تبدأ بالقيم الافتراضية: بحث فارغ، قسم `all`، سير عمل `all`، وفترة تاريخية `null`، وبقية الحقول فارغة/`all`. لا يُطبق تاريخ مستنتج تلقائياً.

| الملف | حقول المرشح | مصادر نطاق التاريخ المسموح |
|---|---|---|
| `executive` | `search`, `dateRange`, `department`, `workflowStatus` | `shipments.submissionDate`, `shipments.createdAt`, `shipments.updatedAt`, `warehouseInspections.arrivalDate` |
| `registration` | `search`, `dateRange`, `department`, `workflowStatus`, `entity`, `supplier`, `countryOfOrigin`, `portOfDischarge` | `shipments.submissionDate`, `shipments.createdAt`, `shipments.updatedAt`, `shipmentItems.invoiceDate` |
| `field-inspection` | `search`, `dateRange`, `department`, `workflowStatus`, `inspector`, `inspectionStatus`, `sealStatus`, `temperatureStatus`, `batchNo`, `itemName` | `fieldInspections.updatedAt`, `shipmentItems.manufacturingDate`, `shipmentItems.expiryDate` |
| `warehouse` | `search`, `dateRange`, `department`, `workflowStatus`, `warehouseContext`, `receiptStatus`, `storageStatus`, `batchNo`, `itemName` | `warehouseInspections.arrivalDate`, `warehouseInspections.updatedAt` |
| `laboratory` | `search`, `dateRange`, `department`, `workflowStatus`, `laboratoryStatus`, `evaluationType`, `batchNo`, `itemName` | `sampleRecords.collectedAt`, `custodyEvents.occurredAt`, `laboratoryResults.testDate` |
| `release` | `search`, `dateRange`, `department`, `workflowStatus`, `permitDestination`, `batchNo`, `itemName` | `releaseCertificates.createdAt`, `transportPermits.issuedAt` |
| `department` | `search`, `dateRange`, `department`, `workflowStatus`, `entity`, `supplier`, `countryOfOrigin`, `portOfDischarge`, `batchNo`, `itemName` | تواريخ الشحن المعرّفة في `SHIPMENT_REPORT_DATE_SOURCES` |
| `audit` | `search`, `dateRange`, `department`, `auditEventType` | `auditLogs.timestamp` |
| `imports` | `search`, `dateRange`, `department`, `importStatus` | `importHistory.createdAt` |

`technical` موجود كملف مرشح في الأنواع لتوسعة مستقبلية، لكنه ليس وحدة من وحدات الكتالوج الـ13 الحالية؛ سلامة البيانات تعرض المخزون دون مرشحات.

## كيف تطبق المرشحات في المخرجات

- العرض والرسوم وCSV الوحدة الحالية تستخدم المرشحات **المطبقة** في مركز التقارير، لا تعديلات المسودة غير المطبقة.
- CSV/طباعة التقرير الشامل يبني كل وحدة مستقلة من اللقطة المحلية نفسها باستخدام قيمها الافتراضية الخاصة، مع النطاق الثابت للقسم عند انطباقه؛ لا ينسخ المرشحات الحالية إلى وحدات أخرى.
- بيانات CSV/JSON تذكر ملف الوحدة والمرشحات وقيمها وتوقيت لقطة البيانات. أسماء الملفات تذكر الوحدة ونوع/عدد المرشحات دون تضمين قيم نصية حساسة.
- كل مؤشر يحمل مراجع المصدر الفعلية؛ لا يضيف النظام سجلات أو فئات صفرية افتراضية ولا يخلط كميات مختلفة الوحدات.

## الحدود والخصوصية

التقارير مشتقة محلياً من Dexie للقراءة فقط. لا تصدّر قيمة إعدادات التطبيق أو محتوى Blob. JSON التحليلي لا يحتوي جداول قاعدة الأعمال كاملة ولا يحل محل النسخ الاحتياطي/الاستعادة. سجلات الإفراج والتصاريح محلية غير رسمية، ولا يُنسب التدقيق إلى مستخدم غير محفوظ في المخطط.
