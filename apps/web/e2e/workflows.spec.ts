import { expect, test, type Page } from '@playwright/test';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PASSWORD = 'EduOrbit@2026';

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email or ID').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

test.describe.serial('Assignment workflow through the UI', () => {
  test('Workflow A: student submits Lab 1 and receives a receipt', async ({ page }) => {
    await login(page, 'student@demo.eduorbit.local');
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Aarav/ })).toBeVisible();
    await page.getByRole('link', { name: /Lab 1: Enumeration of combinatorial objects/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Lab 1: Enumeration of combinatorial objects' })).toBeVisible();
    await expect(page.getByText('Not started')).toBeVisible();
    await page.locator('input[type=file]').setInputFiles({ name: 'lab1-report.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(page.getByRole('button', { name: 'lab1-report.pdf', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('Draft saved').first()).toBeVisible();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
    const receipt = page.getByRole('dialog', { name: 'Submission received' });
    await expect(receipt).toBeVisible();
    await expect(receipt.getByText(/^EO-[A-Z0-9]{10}$/)).toBeVisible();
    await receipt.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText('Submission history')).toBeVisible();
    await expect(page.getByText('You have already submitted this assignment.')).toBeVisible();
  });

  test('Workflow B: faculty evaluates and publishes; student sees marks', async ({ page, browser }) => {
    await login(page, 'faculty@demo.eduorbit.local');
    await page.goto('/faculty/assignments');
    await page.getByRole('row', { name: /Lab 1: Enumeration/ }).getByRole('link', { name: /1\/12/ }).click();
    await expect(page.getByRole('heading', { name: 'Lab 1: Enumeration of combinatorial objects' })).toBeVisible();
    await page.getByRole('row', { name: /Aarav Sharma/ }).getByRole('link', { name: 'Evaluate' }).click();
    await expect(page.getByRole('heading', { name: 'Aarav Sharma' })).toBeVisible();
    // Over-maximum marks are rejected client-side before reaching the server.
    const marks = page.getByRole('complementary').getByRole('spinbutton');
    await expect(marks).toHaveCount(4);
    await marks.nth(0).fill('5');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('Max 4')).toBeVisible();
    await marks.nth(0).fill('3.5');
    await marks.nth(1).fill('3');
    await marks.nth(2).fill('2');
    await marks.nth(3).fill('1');
    await page.getByLabel('Feedback to student').fill('Clear report. Explain the timing curve.');
    await expect(page.getByText('9.5', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: /^Submit/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Submit evaluation' }).click();
    await expect(page.getByText('Evaluation submitted').first()).toBeVisible();
    await page.goto(page.url());
    await page.getByRole('button', { name: 'Publish to student' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('Marks published').first()).toBeVisible();
    await expect(page.getByText(/Published/).first()).toBeVisible();

    const ctx = await browser.newContext();
    const student = await ctx.newPage();
    await login(student, 'student@demo.eduorbit.local');
    await student.goto('/student/results');
    await expect(student.getByRole('row', { name: /Lab 1: Enumeration/ })).toContainText('9.5 / 10');
    await ctx.close();
  });

  test('Workflow D: a student cannot open staff pages for another course', async ({ page }) => {
    await login(page, 'diya.kale@demo.eduorbit.local');
    await page.goto('/faculty/assignments');
    await expect(page.getByText(/No assignments yet|permission/i).first()).toBeVisible();
    await page.goto('/admin/users');
    await expect(page.getByText('Access denied')).toBeVisible();
  });
});

test('@mobile student dashboard and navigation work on a phone', async ({ page }) => {
  await login(page, 'student@demo.eduorbit.local');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
