import { test, expect } from '@playwright/test';

test.describe('Component Generation', () => {
  test('should generate a basic button component', async ({ page }) => {
    // Navigate to the app
    await page.goto('http://localhost:3000');

    // Wait for the page to load
    await page.waitForLoadState('networkidle');

    // Find and fill the chat input (look for textarea or input)
    const chatInput = page.locator('textarea, input[type="text"]').first();
    await expect(chatInput).toBeVisible({ timeout: 10000 });

    // Type a simple component request
    await chatInput.fill('Create a blue button that says "Click me"');

    // Submit the message (look for send button or press Enter)
    await chatInput.press('Enter');

    // Wait for AI response and code generation
    await page.waitForTimeout(3000);

    // Take a screenshot of the preview
    await page.screenshot({ path: 'e2e/screenshots/button-component.png', fullPage: true });

    // Check if preview iframe exists
    const previewFrame = page.frameLocator('iframe').first();
    const hasPreview = await previewFrame.locator('body').count() > 0;

    console.log('Preview frame detected:', hasPreview);

    // Take another screenshot after waiting for rendering
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'e2e/screenshots/button-component-final.png', fullPage: true });
  });

  test('should generate a card component', async ({ page }) => {
    await page.goto('http://localhost:3000');
    await page.waitForLoadState('networkidle');

    const chatInput = page.locator('textarea, input[type="text"]').first();
    await expect(chatInput).toBeVisible({ timeout: 10000 });

    await chatInput.fill('Create a product card with an image, title, description, and price');
    await chatInput.press('Enter');

    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'e2e/screenshots/card-component.png', fullPage: true });
  });

  test('should generate a form component', async ({ page }) => {
    await page.goto('http://localhost:3000');
    await page.waitForLoadState('networkidle');

    const chatInput = page.locator('textarea, input[type="text"]').first();
    await expect(chatInput).toBeVisible({ timeout: 10000 });

    await chatInput.fill('Create a login form with email and password fields');
    await chatInput.press('Enter');

    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'e2e/screenshots/form-component.png', fullPage: true });
  });
});
