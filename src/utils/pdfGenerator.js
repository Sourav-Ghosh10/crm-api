const PDFDocument = require('pdfkit');
const moment = require('moment');
const path = require('path');
const fs = require('fs');

const LOGO_PATH = path.join(__dirname, '..', 'assets', 'nrnst-logo.png');

const numberToWords = (num) => {
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const rounded = Math.round(Number(num) || 0);
  if (rounded === 0) return 'Zero';

  const convert = (n) => {
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + ones[n % 10] : '');
    if (n < 1000) return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + convert(n % 100) : '');
    if (n < 100000) return convert(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 !== 0 ? ' ' + convert(n % 1000) : '');
    if (n < 10000000) return convert(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 !== 0 ? ' ' + convert(n % 100000) : '');
    return String(n);
  };

  return convert(rounded);
};

/**
 * Generates a PDF payslip matching the employee portal payslip layout
 * @param {Object} payslip - Payslip data
 * @param {Object} user - User data
 * @param {Object} [officeLocation] - Optional office location data
 * @returns {Promise<Buffer>} - PDF as buffer
 */
const generatePayslipPDF = async (payslip, user = {}, officeLocation = null) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 30, size: 'A4' });
      const chunks = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const left = 35;
      const boxWidth = doc.page.width - left * 2; // 525pt on A4 (595pt)
      const right = left + boxWidth;
      const top = 35;

      const monthName = moment().month((payslip.month || 1) - 1).format('MMMM');
      const companyName = 'NRNST TECH PRIVATE LIMITED';
      const companyAddress = officeLocation?.address
        ? [
            officeLocation.address.street,
            officeLocation.address.city,
            officeLocation.address.state,
          ]
            .filter(Boolean)
            .join(', ') + (officeLocation.address.zipCode ? ` - ${officeLocation.address.zipCode}` : '')
        : '';

      // 1. Header Box (dynamic height so multi-line addresses never overlap the subtitle)
      const addressX = left + 105;
      const addressWidth = boxWidth - 210;
      let addressHeight = 0;
      if (companyAddress) {
        doc.font('Helvetica').fontSize(8.5);
        addressHeight = doc.heightOfString(companyAddress, { width: addressWidth, align: 'center' });
      }
      const subtitleY = companyAddress ? top + 34 + addressHeight + 6 : top + 40;
      const headerHeight = Math.max(82, subtitleY - top + 24);

      doc.rect(left, top, boxWidth, headerHeight).strokeColor('#000000').lineWidth(0.8).stroke();

      if (fs.existsSync(LOGO_PATH)) {
        doc.image(LOGO_PATH, left + 14, top + (headerHeight - 38) / 2, { fit: [80, 38] });
      }

      doc.font('Helvetica-Bold').fontSize(15).fillColor('#000000')
        .text(companyName, left, top + 14, { width: boxWidth, align: 'center' });

      if (companyAddress) {
        doc.font('Helvetica').fontSize(8.5).fillColor('#444444')
          .text(companyAddress, addressX, top + 34, { width: addressWidth, align: 'center' });
      }

      doc.font('Helvetica-Bold').fontSize(11).fillColor('#000000')
        .text(`Payslip for the month of ${monthName} ${payslip.year}`, left, subtitleY, {
          width: boxWidth,
          align: 'center',
        });

      // 2. Employee Details (2-column bordered section)
      const detailsTop = top + headerHeight;
      const detailsHeight = 128;
      const midX = left + boxWidth / 2;

      doc.rect(left, detailsTop, boxWidth, detailsHeight).strokeColor('#000000').lineWidth(0.8).stroke();
      doc.moveTo(midX, detailsTop).lineTo(midX, detailsTop + detailsHeight).stroke();

      const employeeName = user?.personalInfo
        ? `${user.personalInfo.firstName || ''} ${user.personalInfo.lastName || ''}`.trim()
        : '';
      const employeeIdStr = user?.employeeId || user?.employment?.employeeId || '';
      const designation = user?.employment?.designation?.name || user?.employment?.designation || '';
      const department = user?.employment?.department?.name || user?.employment?.department || '';
      const rawJoinDate = user?.employment?.dateOfJoining || user?.employment?.joinDate;
      const joinDate =
        rawJoinDate && !isNaN(new Date(rawJoinDate).getTime())
          ? moment(rawJoinDate).format('DD MMM YYYY')
          : '';
      const locationName = officeLocation?.name || user?.employment?.location || '';
      const salaryConfigData =
        payslip.salaryConfigId && typeof payslip.salaryConfigId === 'object' ? payslip.salaryConfigId : null;
      const bankName = user?.employment?.bankName || user?.bankDetails?.bankName || salaryConfigData?.bankName || '';
      const bankAccount =
        user?.employment?.bankAccountNo || user?.bankDetails?.accountNumber || salaryConfigData?.bankAccountNo || '';
      const ifscCode = user?.employment?.ifscCode || user?.bankDetails?.ifscCode || '';
      const panNumber = user?.employment?.panNumber || user?.personalInfo?.panNumber || '';
      const pfUan = user?.employment?.uanNumber || '';

      const leftRows = [
        ['Name:', employeeName, true],
        ['Joining Date:', joinDate, false],
        ['Designation:', designation, false],
        ['Department:', department, false],
        ['Location:', locationName, false],
        ['Effective Work Days:', String(payslip.daysWorked ?? ''), false],
        ['LOP:', String(payslip.lopDays ?? 0), false],
      ];

      const rightRows = [
        ['Employee No:', employeeIdStr, true],
        ['Bank Name:', bankName, false],
        ['Bank Account No:', bankAccount, false],
        ['IFSC Code:', ifscCode, false],
        ['PAN Number:', panNumber, false],
        ['PF UAN:', pfUan, false],
      ];

      const rowStep = 16.5;
      leftRows.forEach(([label, val, boldVal], i) => {
        const y = detailsTop + 9 + i * rowStep;
        doc.font('Helvetica').fontSize(9).fillColor('#333333').text(label, left + 10, y, { width: 100 });
        doc.font(boldVal ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#000000')
          .text(String(val || ''), left + 112, y, { width: boxWidth / 2 - 120, ellipsis: true });
      });

      rightRows.forEach(([label, val, boldVal], i) => {
        const y = detailsTop + 9 + i * rowStep;
        doc.font('Helvetica').fontSize(9).fillColor('#333333').text(label, midX + 10, y, { width: 95 });
        doc.font(boldVal ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#000000')
          .text(String(val || ''), midX + 107, y, { width: boxWidth / 2 - 115, ellipsis: true });
      });

      // 3. Earnings & Deductions 5-column Table
      const tableTop = detailsTop + detailsHeight;
      const colWidths = [150, 62, 62, 175, 76]; // sum = 525
      const colX = [
        left,
        left + colWidths[0],
        left + colWidths[0] + colWidths[1],
        left + colWidths[0] + colWidths[1] + colWidths[2],
        left + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3],
      ];

      const headerRowH = 22;
      doc.rect(left, tableTop, boxWidth, headerRowH).fill('#f5f5f5').strokeColor('#000000').lineWidth(0.8).stroke();
      doc.rect(left, tableTop, boxWidth, headerRowH).strokeColor('#000000').lineWidth(0.8).stroke();

      const headers = [
        { label: 'Earnings', align: 'left' },
        { label: 'Full', align: 'right' },
        { label: 'Actual', align: 'right' },
        { label: 'Deductions', align: 'left' },
        { label: 'Actual', align: 'right' },
      ];
      headers.forEach((h, idx) => {
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#000000').text(
          h.label,
          colX[idx] + 6,
          tableTop + 6,
          { width: colWidths[idx] - 12, align: h.align }
        );
      });

      const allowances = (payslip.items || []).filter((item) => item.type === 'ALLOWANCE');
      const deductions = (payslip.items || []).filter((item) => item.type === 'DEDUCTION');
      const getDisplayedDeductionAmount = (ded) => {
        if (typeof ded?.netDeductionAmount === 'number') {
          return Math.round(ded.netDeductionAmount);
        }
        const raw = Number(ded?.amount || 0);
        if (ded?.netPayDeductionMode === 'HALF') {
          return Math.round(raw / 2);
        }
        return Math.round(raw);
      };
      const rowCount = Math.max(allowances.length, deductions.length, 5);
      const dataRowH = 21;

      let yCursor = tableTop + headerRowH;
      for (let i = 0; i < rowCount; i++) {
        const earn = allowances[i];
        const ded = deductions[i];
        const bg = i % 2 === 0 ? '#ffffff' : '#fafafa';

        doc.rect(left, yCursor, boxWidth, dataRowH).fill(bg);
        doc.moveTo(left, yCursor + dataRowH).lineTo(right, yCursor + dataRowH)
          .strokeColor('#dddddd').lineWidth(0.5).stroke();

        if (earn) {
          const amtStr = Math.round(Number(earn.amount || 0)).toLocaleString('en-IN');
          doc.font('Helvetica').fontSize(9).fillColor('#000000')
            .text(earn.name || '', colX[0] + 6, yCursor + 6, { width: colWidths[0] - 12, ellipsis: true })
            .text(amtStr, colX[1] + 6, yCursor + 6, { width: colWidths[1] - 12, align: 'right' })
            .text(amtStr, colX[2] + 6, yCursor + 6, { width: colWidths[2] - 12, align: 'right' });
        }
        if (ded) {
          const dedStr = getDisplayedDeductionAmount(ded).toLocaleString('en-IN');
          doc.font('Helvetica').fontSize(9).fillColor('#000000')
            .text(ded.name || '', colX[3] + 6, yCursor + 6, { width: colWidths[3] - 12, ellipsis: true })
            .text(dedStr, colX[4] + 6, yCursor + 6, { width: colWidths[4] - 12, align: 'right' });
        }

        yCursor += dataRowH;
      }

      // Total Row
      const totalRowH = 22;
      doc.rect(left, yCursor, boxWidth, totalRowH).fill('#f0f0f0');
      doc.rect(left, yCursor, boxWidth, totalRowH).strokeColor('#000000').lineWidth(0.8).stroke();

      const grossStr = String(Math.round(Number(payslip.grossEarnings || 0)));
      const displayedTotalDeductions = deductions.length > 0
        ? deductions.reduce((sum, ded) => sum + getDisplayedDeductionAmount(ded), 0)
        : Math.round(Number(payslip.totalDeductions || 0));
      const dedTotalStr = String(displayedTotalDeductions);

      doc.font('Helvetica-Bold').fontSize(9).fillColor('#000000')
        .text('Total Earnings: INR.', colX[0] + 6, yCursor + 6, { width: colWidths[0] - 12 })
        .text(grossStr, colX[1] + 6, yCursor + 6, { width: colWidths[1] - 12, align: 'right' })
        .text(grossStr, colX[2] + 6, yCursor + 6, { width: colWidths[2] - 12, align: 'right' })
        .text('Total Deductions: INR.', colX[3] + 6, yCursor + 6, { width: colWidths[3] - 12 })
        .text(dedTotalStr, colX[4] + 6, yCursor + 6, { width: colWidths[4] - 12, align: 'right' });

      // Draw vertical column dividers across the entire table (header + rows + totals)
      const tableBottom = yCursor + totalRowH;
      doc.rect(left, tableTop, boxWidth, tableBottom - tableTop).strokeColor('#000000').lineWidth(0.8).stroke();
      for (let c = 1; c < colX.length; c++) {
        doc.moveTo(colX[c], tableTop).lineTo(colX[c], tableBottom).strokeColor('#000000').lineWidth(0.8).stroke();
      }

      // 4. Net Pay Row
      const netPayH = 26;
      const netPayTop = tableBottom;
      doc.rect(left, netPayTop, boxWidth, netPayH).strokeColor('#000000').lineWidth(0.8).stroke();
      const netPayRounded = Math.round(Number(payslip.netPay || 0));
      doc.font('Helvetica').fontSize(9.5).fillColor('#000000')
        .text('Net Pay for the month (Total Earnings - Total Deductions):', left + 10, netPayTop + 8);
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#000000')
        .text(`Rs. ${netPayRounded.toLocaleString('en-IN')}`, left + 10, netPayTop + 7.5, {
          width: boxWidth - 16,
          align: 'right',
        });

      // 5. Amount in Words Row
      const wordsTop = netPayTop + netPayH;
      const wordsH = 24;
      doc.rect(left, wordsTop, boxWidth, wordsH).strokeColor('#000000').lineWidth(0.8).stroke();
      doc.font('Helvetica-Oblique').fontSize(9).fillColor('#333333')
        .text(`(Rupees ${numberToWords(netPayRounded)} Only)`, left + 10, wordsTop + 7);

      // 6. System Generated Footer Row
      const footerTop = wordsTop + wordsH;
      const footerH = 26;
      doc.rect(left, footerTop, boxWidth, footerH).strokeColor('#000000').lineWidth(0.8).stroke();
      doc.font('Helvetica').fontSize(8.5).fillColor('#555555')
        .text('This is a system generated payslip and does not require signature.', left, footerTop + 9, {
          width: boxWidth,
          align: 'center',
        });

      // 7. Print Date below outer box
      doc.font('Helvetica').fontSize(8).fillColor('#666666')
        .text(`Print Date: ${moment().format('DD MMM YYYY, hh:mm A')}`, left, footerTop + footerH + 10);

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

module.exports = { generatePayslipPDF };
