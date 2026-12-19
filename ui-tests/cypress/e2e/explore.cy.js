describe('Explore on a phone', () => {
  beforeEach(() => cy.visit('/'));

  it('lists all 10 places', () => {
    cy.get('.place').should('have.length', 10);
    cy.contains('.list-head', '10 places');
  });

  it('combines search and category', () => {
    cy.get('[data-act="cat"][data-v="hospital"]').click();
    cy.get('.place').should('have.length', 4);
    cy.get('#q').type('indore');
    cy.get('.place').should('have.length', 1).and('contain', 'MY Hospital');
  });

  it('keeps focus in the search box while typing', () => {
    cy.get('#q').type('bhopal');
    cy.focused().should('have.id', 'q').and('have.value', 'bhopal');
  });

  it('shows typed HTML as text and never runs it', () => {
    const alert = cy.stub();
    cy.on('window:alert', alert);
    cy.get('#q').type('"><img src=x onerror=alert(1)>');
    cy.get('#app img').should('not.exist');
    cy.contains('.list-head', '0 places').then(() => expect(alert).not.to.have.been.called);
  });
});
