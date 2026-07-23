// ponytail: Config for quiz settings and EmailJS.
// To enable email notifications:
// 1. Create account at https://www.emailjs.com/
// 2. Create an email service (Gmail, Outlook, etc.)
// 3. Create an email template with variables: {{student_name}}, {{score}}, {{total}}, {{time_taken}}, {{date}}
// 4. Replace the values below with your credentials

const CONFIG = {
  questionsPerTest: 50,
  testDurationMinutes: 30,
  pointsPerQuestion: 0.2,
  // True/false partial scoring: 4/4 correct = full, 3/4 = half, ≤2/4 = 0
  tfPartialScoring: true,
  appName: 'Luyện Tập Toán',
  appSubtitle: 'Phân Số & Các Chủ Đề Khác',

  emailjs: {
    enabled: false, // Set to true after configuring
    serviceId: 'YOUR_SERVICE_ID',
    templateId: 'YOUR_TEMPLATE_ID',
    publicKey: 'YOUR_PUBLIC_KEY',
    teacherEmail: 'vulinhst313@gmail.com'
  },

  // Google Apps Script Web App URL
  gasUrl: 'https://script.google.com/macros/s/AKfycbyoTvexvxDZo8q8Iz4OrrwaG6sU5AnmLxPN_i5PKPBLqO3iHpQHmU2OaRbXjGgAmiV7dQ/exec'
};
