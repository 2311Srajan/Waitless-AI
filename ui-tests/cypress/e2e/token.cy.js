describe('Virtual token', () => {
  it('finishes the queue and adds the visit to the accuracy report', () => {
    cy.visit('/#/staff');
    cy.get('#sLoc').select('lab-indore');
    cy.get('#sQ').clear().type('5');
    cy.contains('button', 'Push live update').click();
    cy.contains('#toast', 'City Diagnostic Lab');

    cy.visit('/#/place/lab-indore');
    cy.contains('button', 'Get virtual token').click();
    cy.get('.token-no').invoke('text').should('match', /^W-\d{3}$/);
    cy.get('[data-act="speed"][data-v="60"]').click(); // 60x demo clock: 2 simulated minutes per 2 s

    cy.contains('h2', 'your turn', { timeout: 60000 });
    cy.visit('/#/insights');
    cy.contains('.kpis div', 'visits checked').find('b').should('have.text', '61');
  });
});
