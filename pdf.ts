import { jsPDF } from 'jspdf';

export interface ReportCardPayload {
  school_name: string;
  school_address?: string;
  student_name: string;
  identifier_code?: string;
  class_name?: string;
  average_score: number;
  overall_grade: string;
  attendance_summary: string;
  teacher_comment: string;
  principal_comment: string;
  session_name?: string;
  term_name?: string;
  next_term_begins?: string;
  subjects?: Array<{
    subject_name: string;
    ca_score: number;
    exam_score: number;
    total_score: number;
    grade: string;
    remarks: string;
  }>;
}

export function downloadReportCardPdf(data: ReportCardPayload): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(data.school_name || 'EduNexa Institution', 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(data.school_address || 'Official Academic Report Card', 40, 62);
  doc.text(`${data.session_name || '2026/2027 Session'} · ${data.term_name || 'First Term'}`, pageWidth - 40, 62, { align: 'right' });

  // Student info block
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Student Information', 40, 118);
  doc.setDrawColor(226, 232, 240);
  doc.line(40, 125, pageWidth - 40, 125);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Student Name: ${data.student_name}`, 40, 146);
  doc.text(`Student ID: ${data.identifier_code || 'N/A'}`, 320, 146);
  doc.text(`Class: ${data.class_name || 'N/A'}`, 40, 166);
  doc.text(`Attendance: ${data.attendance_summary || 'Recorded'}`, 320, 166);

  // Table Header
  let y = 205;
  doc.setFillColor(241, 245, 249);
  doc.rect(40, y - 16, pageWidth - 80, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.text('Subject', 48, y);
  doc.text('CA', 260, y);
  doc.text('Exam', 315, y);
  doc.text('Total', 375, y);
  doc.text('Grade', 435, y);
  doc.text('Remark', 490, y);
  y += 22;

  doc.setFont('helvetica', 'normal');
  const rows = data.subjects && data.subjects.length > 0 ? data.subjects : [];
  for (const s of rows) {
    doc.text(s.subject_name.slice(0, 32), 48, y);
    doc.text(String(s.ca_score), 260, y);
    doc.text(String(s.exam_score), 315, y);
    doc.text(String(s.total_score), 375, y);
    doc.text(String(s.grade), 435, y);
    doc.text(String(s.remarks || ''), 490, y);
    doc.setDrawColor(241, 245, 249);
    doc.line(40, y + 6, pageWidth - 40, y + 6);
    y += 24;
  }

  y += 18;
  doc.setFillColor(239, 246, 255);
  doc.rect(40, y - 14, pageWidth - 80, 42, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 64, 175);
  doc.text(`Average Score: ${data.average_score}%`, 54, y + 10);
  doc.text(`Overall Grade: ${data.overall_grade}`, 250, y + 10);
  doc.text(`Next Term Begins: ${data.next_term_begins || 'Jan 11, 2027'}`, 390, y + 10);

  y += 58;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text("Class Teacher's Comment:", 40, y);
  doc.setFont('helvetica', 'normal');
  doc.text(doc.splitTextToSize(data.teacher_comment || '—', pageWidth - 80), 40, y + 16);

  y += 58;
  doc.setFont('helvetica', 'bold');
  doc.text("Principal's Comment:", 40, y);
  doc.setFont('helvetica', 'normal');
  doc.text(doc.splitTextToSize(data.principal_comment || '—', pageWidth - 80), 40, y + 16);

  // Signatures
  y += 88;
  doc.setDrawColor(148, 163, 184);
  doc.line(40, y, 200, y);
  doc.line(pageWidth - 200, y, pageWidth - 40, y);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Teacher Signature', 40, y + 14);
  doc.text('Principal / Stamp', pageWidth - 200, y + 14);

  const safeName = (data.student_name || 'student').replace(/[^a-z0-9]/gi, '_').toLowerCase();
  doc.save(`edunexa_report_card_${safeName}.pdf`);
}
