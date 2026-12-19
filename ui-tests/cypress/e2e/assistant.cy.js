describe('Ask AI when the AI service is down', () => {
  it('falls back to the offline answer', () => {
    cy.intercept('POST', '**', { statusCode: 503, body: {} }).as('ai');
    cy.visit('/#/ask');
    cy.get('#askQ').type('AIIMS Bhopal wait time{enter}');
    cy.wait('@ai');
    cy.get('.msg.user').should('contain', 'AIIMS Bhopal');
    cy.get('.msg.bot', { timeout: 20000 }).last().should('contain', 'AIIMS').and('contain', 'Offline answer');
  });
});
