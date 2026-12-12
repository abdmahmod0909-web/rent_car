/**
 * ⚠️  LEGAL REVIEW REQUIRED BEFORE LAUNCH ⚠️
 * These default contract templates are a balanced starting point written by a developer, NOT legal advice.
 * They MUST be reviewed and adapted by a licensed lawyer in the governing jurisdiction (Jordan by default)
 * before any real booking is made. The admin template editor shows the same notice (see LEGAL_NOTICE).
 *
 * Placeholders: {{name}} is HTML-escaped, {{{name}}} is trusted HTML built by the server.
 */
export const LEGAL_NOTICE =
  'The default contract template must be reviewed by a licensed local lawyer before launch. It is provided as a starting point only and is not legal advice.';

export const TEMPLATE_PLACEHOLDERS = [
  'booking_ref', 'date', 'lessor_name', 'lessor_cr', 'lessor_phone', 'lessor_address',
  'lessee_name', 'lessee_id', 'lessee_license', 'lessee_license_expiry', 'lessee_phone', 'lessee_email',
  'car_desc', 'car_plate', 'car_color', 'start', 'end', 'pickup_terms', 'return_terms', 'area',
  'price_table', 'deposit', 'mileage_policy', 'fuel_policy', 'insurance', 'late_fee', 'cancellation_policy',
  'tracking_interval', 'retention_days', 'governing_law', 'currency',
];

export const DEFAULT_TEMPLATE_EN = `
<h1>Vehicle Rental Agreement</h1>
<p><strong>Agreement No.:</strong> {{booking_ref}} &nbsp; <strong>Date:</strong> {{date}}</p>

<h2>1. Parties</h2>
<p><strong>Lessor (Rental Company):</strong> {{lessor_name}}, Commercial Reg. No. {{lessor_cr}}, {{lessor_address}}, Tel {{lessor_phone}}.</p>
<p><strong>Lessee (Renter):</strong> {{lessee_name}}, ID/Passport No. {{lessee_id}}, Driving License No. {{lessee_license}} (valid until {{lessee_license_expiry}}), Tel {{lessee_phone}}, Email {{lessee_email}}.</p>
<p>The booking is made through the Rentee platform, which acts as an intermediary and is not a party to the rental itself except as stated in clause 14.</p>

<h2>2. Vehicle</h2>
<p>{{car_desc}}, colour {{car_color}}, plate number {{car_plate}} (the "Vehicle"). Its condition at handover is recorded by the time-stamped photographs taken in the Rentee app by the parties (front, back, left, right, interior). Those photographs form part of this Agreement.</p>

<h2>3. Rental period and handover</h2>
<p>From {{start}} to {{end}}. Handover: {{pickup_terms}}. Return: {{return_terms}}.</p>
<p>The Lessor shall deliver the Vehicle clean, roadworthy and with the equipment normally supplied. The Lessee shall inspect the Vehicle and record any visible damage in the handover photographs before accepting it.</p>

<h2>4. Price, payment and deposit</h2>
{{{price_table}}}
<p>A refundable security deposit of {{deposit}} {{currency}} is collected with the payment. It is released in full within a reasonable time after the Vehicle is returned in the same condition as recorded at handover (fair wear and tear excepted). The Lessor may deduct only documented damage or unpaid charges, shown by comparing the handover and return photographs, and shall give the Lessee the evidence for any deduction.</p>

<h2>5. Permitted use and area</h2>
<p>The Lessee may drive the Vehicle only within the following area: <strong>{{area}}</strong>. The Vehicle may not be used for racing, towing, carrying passengers or goods for hire, illegal purposes, or driven by anyone who is not the Lessee unless the Lessor agreed in writing. Only the Lessee holding a valid license may drive.</p>

<h2>6. Location tracking and consent</h2>
<p>The Lessee expressly consents that, during the rental period only, the Rentee mobile app records the location of the Vehicle/device about every {{tracking_interval}} seconds and when it moves significantly, to (a) verify that the Vehicle stays inside the permitted area, (b) locate the Vehicle if it is lost, stolen or involved in an accident, and (c) resolve disputes. The Lessor and Rentee may see this data; it is not sold or used for advertising. Tracking stops automatically when the rental ends and data is deleted after {{retention_days}} days unless needed for an open dispute or required by law. If the Vehicle leaves the permitted area or tracking is switched off, the Lessor will be notified and may contact the Lessee; repeated or unexplained breaches may be treated as a breach of this Agreement. Switching off location sharing in order to hide the Vehicle's position is a breach.</p>

<h2>7. Mileage and fuel</h2>
<p>Mileage: {{mileage_policy}}. Fuel: {{fuel_policy}}.</p>

<h2>8. Insurance and accident liability</h2>
<p>{{insurance}}</p>
<p>The Lessee must immediately notify the Lessor and the police of any accident, theft or damage, must not admit liability to third parties, and must provide the police report. The Lessee is liable for damage and losses caused by their breach of this Agreement, negligence, driving under the influence, or use outside the permitted area or terms of the insurance policy, up to the full value of the loss. Where the Vehicle is damaged without such breach, the Lessee's liability is limited to the deposit and any insurance excess stated above. The Lessor is responsible for mechanical failures not caused by the Lessee and shall provide a replacement vehicle or refund the unused rental days.</p>

<h2>9. Late return</h2>
<p>{{late_fee}} The Lessee should contact the Lessor before the end of the period to request an extension, which the Lessor may accept or refuse. No late charge applies if the delay was caused by a mechanical failure of the Vehicle or by the Lessor.</p>

<h2>10. Fines and tolls</h2>
<p>The Lessee is responsible for traffic fines, tolls and parking charges incurred during the rental period. The Lessor may pass on the fine amount with proof, and may charge a reasonable, disclosed administration fee only if one was stated before booking.</p>

<h2>11. Damage and photo evidence</h2>
<p>The handover photographs and the return photographs are the primary evidence of the Vehicle's condition. Damage that is not visible in the handover photographs and appears in the return photographs is presumed to have occurred during the rental, unless the Lessee shows otherwise. Either party may raise a dispute through the Rentee app; Rentee may review the photographs, contract, chat and tracking record to help resolve it, without replacing the courts.</p>

<h2>12. Cancellation and refunds</h2>
<p>{{cancellation_policy}}</p>
<p>If the Lessor cancels or cannot provide the Vehicle, the Lessee receives a full refund.</p>

<h2>13. Delivery</h2>
<p>If delivery or collection at the Lessee's location is selected, the Lessee must be available at the agreed place and time. The delivery fee shown in the price table is non-refundable once the delivery has been carried out.</p>

<h2>14. Platform fee and data</h2>
<p>Rentee charges the Lessor a platform fee on the booking; it is not an extra charge to the Lessee beyond the price shown. Personal data and documents (ID, license) are used only to perform this Agreement, for legal compliance and for fraud prevention, and are stored encrypted.</p>

<h2>15. Termination</h2>
<p>Either party may terminate for the other's material breach after notice. On termination the Lessee must return the Vehicle immediately; amounts for unused days are refunded where the Lessor is at fault.</p>

<h2>16. Governing law and disputes</h2>
<p>This Agreement is governed by the laws of {{governing_law}}. The parties shall first try to resolve any dispute amicably, including through the Rentee dispute process, before going to the competent courts of {{governing_law}}.</p>

<h2>17. Electronic signature</h2>
<p>The parties agree that signing in the Rentee app (typed name, drawn signature, date/time, IP address and device information, and the exact version of this text identified by its fingerprint) is a valid signature and that the electronic record is evidence of their agreement.</p>
`.trim();

export const DEFAULT_TEMPLATE_AR = `
<h1>عقد إيجار مركبة</h1>
<p><strong>رقم العقد:</strong> {{booking_ref}} &nbsp; <strong>التاريخ:</strong> {{date}}</p>

<h2>١. الأطراف</h2>
<p><strong>المؤجِّر (شركة التأجير):</strong> {{lessor_name}}، رقم السجل التجاري {{lessor_cr}}، {{lessor_address}}، هاتف {{lessor_phone}}.</p>
<p><strong>المستأجِر:</strong> {{lessee_name}}، رقم الهوية/جواز السفر {{lessee_id}}، رقم رخصة القيادة {{lessee_license}} (سارية حتى {{lessee_license_expiry}})، هاتف {{lessee_phone}}، بريد إلكتروني {{lessee_email}}.</p>
<p>يتم الحجز عبر منصة Rentee التي تعمل وسيطاً ولا تُعدّ طرفاً في الإيجار إلا فيما ورد في البند ١٤.</p>

<h2>٢. المركبة</h2>
<p>{{car_desc}}، اللون {{car_color}}، رقم اللوحة {{car_plate}} («المركبة»). تُوثَّق حالة المركبة عند التسليم بصور مؤرَّخة يلتقطها الطرفان داخل التطبيق (أمامية، خلفية، يسار، يمين، داخلية)، وتُعدّ هذه الصور جزءاً من هذا العقد.</p>

<h2>٣. مدة الإيجار والتسليم</h2>
<p>من {{start}} إلى {{end}}. التسليم: {{pickup_terms}}. الإرجاع: {{return_terms}}.</p>
<p>يلتزم المؤجِّر بتسليم المركبة نظيفة وصالحة للسير ومزوَّدة بالتجهيزات المعتادة، ويلتزم المستأجِر بفحصها وتسجيل أي ضرر ظاهر في صور التسليم قبل استلامها.</p>

<h2>٤. السعر والدفع والتأمين المسترد</h2>
{{{price_table}}}
<p>يُحصَّل مبلغ تأمين مسترد قدره {{deposit}} {{currency}} مع الدفعة، ويُرد كاملاً خلال مدة معقولة بعد إرجاع المركبة بالحالة المسجلة عند التسليم (باستثناء الاستهلاك العادي). لا يجوز للمؤجِّر الخصم إلا مقابل ضرر موثَّق أو مبالغ مستحقة، بدلالة مقارنة صور التسليم والإرجاع، ويلتزم بتزويد المستأجِر بالأدلة على أي خصم.</p>

<h2>٥. الاستخدام المسموح والمنطقة</h2>
<p>لا يجوز للمستأجِر قيادة المركبة إلا ضمن المنطقة التالية: <strong>{{area}}</strong>. ولا يجوز استخدامها في السباقات أو القطر أو نقل الركاب أو البضائع بأجر أو لأي غرض غير قانوني، ولا يقودها غير المستأجِر إلا بموافقة خطية من المؤجِّر. ولا يقود المركبة إلا المستأجِر حامل رخصة سارية.</p>

<h2>٦. تتبع الموقع والموافقة</h2>
<p>يوافق المستأجِر صراحةً على أن يسجّل تطبيق Rentee موقع المركبة/الجهاز خلال مدة الإيجار فقط، كل {{tracking_interval}} ثانية تقريباً وعند الحركة الملحوظة، وذلك (أ) للتحقق من بقاء المركبة ضمن المنطقة المسموحة، (ب) لتحديد موقعها عند الفقدان أو السرقة أو الحادث، (ج) للمساعدة في حل النزاعات. يمكن للمؤجِّر والمنصة الاطلاع على هذه البيانات، ولا تُباع ولا تُستخدم للإعلانات. يتوقف التتبع تلقائياً عند انتهاء الإيجار وتُحذف البيانات بعد {{retention_days}} يوماً ما لم تلزم لنزاع قائم أو بحكم القانون. إذا خرجت المركبة من المنطقة المسموحة أو أُوقف التتبع، يُبلَّغ المؤجِّر وله التواصل مع المستأجِر، وقد يُعدّ التكرار أو الإيقاف غير المبرَّر إخلالاً بالعقد. ويُعدّ إيقاف مشاركة الموقع بقصد إخفاء موقع المركبة إخلالاً.</p>

<h2>٧. الكيلومترات والوقود</h2>
<p>الكيلومترات: {{mileage_policy}}. الوقود: {{fuel_policy}}.</p>

<h2>٨. التأمين ومسؤولية الحوادث</h2>
<p>{{insurance}}</p>
<p>يجب على المستأجِر إبلاغ المؤجِّر والشرطة فوراً بأي حادث أو سرقة أو ضرر، وعدم الإقرار بالمسؤولية أمام الغير، وتقديم تقرير الشرطة. يتحمل المستأجِر الأضرار والخسائر الناتجة عن إخلاله بالعقد أو إهماله أو القيادة تحت تأثير المحظورات أو الاستخدام خارج المنطقة المسموحة أو شروط التأمين، حتى كامل قيمة الخسارة. وإذا وقع الضرر دون إخلال من المستأجِر فتقتصر مسؤوليته على مبلغ التأمين المسترد وأي تحمّل تأميني مذكور أعلاه. ويتحمل المؤجِّر الأعطال الميكانيكية غير الناتجة عن المستأجِر ويوفر مركبة بديلة أو يرد قيمة الأيام غير المستخدمة.</p>

<h2>٩. التأخر في الإرجاع</h2>
<p>{{late_fee}} وعلى المستأجِر التواصل مع المؤجِّر قبل انتهاء المدة لطلب التمديد، وللمؤجِّر قبوله أو رفضه. ولا تُفرض رسوم تأخير إذا كان التأخر بسبب عطل ميكانيكي في المركبة أو بسبب المؤجِّر.</p>

<h2>١٠. المخالفات والرسوم</h2>
<p>يتحمل المستأجِر المخالفات المرورية والرسوم وأجور الوقوف خلال مدة الإيجار، ويجوز للمؤجِّر تحميله قيمتها بإثبات، ولا يجوز فرض رسوم إدارية إلا إذا كانت معلنة قبل الحجز وبمبلغ معقول.</p>

<h2>١١. الأضرار والأدلة المصوّرة</h2>
<p>تُعدّ صور التسليم وصور الإرجاع الدليل الأساسي على حالة المركبة. وما لم يكن ظاهراً في صور التسليم وظهر في صور الإرجاع يُفترض حدوثه خلال الإيجار ما لم يثبت المستأجِر خلاف ذلك. ولأي طرف رفع نزاع عبر التطبيق، وللمنصة مراجعة الصور والعقد والمحادثة وسجل التتبع للمساعدة في حله دون أن يحل ذلك محل القضاء.</p>

<h2>١٢. الإلغاء والاسترداد</h2>
<p>{{cancellation_policy}}</p>
<p>إذا ألغى المؤجِّر الحجز أو تعذر عليه توفير المركبة يحصل المستأجِر على استرداد كامل.</p>

<h2>١٣. التوصيل</h2>
<p>عند اختيار التوصيل أو الاستلام من موقع المستأجِر يجب أن يتواجد في المكان والوقت المتفق عليهما. ورسوم التوصيل غير مستردة بعد تنفيذ التوصيل.</p>

<h2>١٤. رسوم المنصة والبيانات</h2>
<p>تتقاضى Rentee رسم منصة من المؤجِّر على الحجز، ولا تُضاف على المستأجِر زيادة عن السعر المعروض. تُستخدم البيانات الشخصية والوثائق (الهوية والرخصة) لتنفيذ هذا العقد والامتثال القانوني ومنع الاحتيال فقط، وتُخزَّن مشفّرة.</p>

<h2>١٥. الإنهاء</h2>
<p>لأي طرف إنهاء العقد عند إخلال جوهري من الطرف الآخر بعد إخطاره، وعلى المستأجِر إرجاع المركبة فوراً، وتُرد قيمة الأيام غير المستخدمة إذا كان الخطأ على المؤجِّر.</p>

<h2>١٦. القانون الواجب التطبيق وحل النزاعات</h2>
<p>يخضع هذا العقد لقوانين {{governing_law}}. يسعى الطرفان أولاً إلى حل أي نزاع ودياً بما في ذلك عبر آلية النزاعات في المنصة قبل اللجوء إلى المحاكم المختصة في {{governing_law}}.</p>

<h2>١٧. التوقيع الإلكتروني</h2>
<p>يقر الطرفان بأن التوقيع داخل التطبيق (الاسم المكتوب والتوقيع المرسوم والتاريخ والوقت وعنوان IP ومعلومات الجهاز والنسخة الدقيقة من هذا النص بحسب بصمتها) توقيع صحيح، وأن السجل الإلكتروني دليل على موافقتهما.</p>
`.trim();
