// Preços (em centavos). O valor é sempre calculado aqui no servidor.
// Crianças: 1 = 29,90 | 2 = 39,90 | 3 = 49,90 | cada criança a mais + 10,00. Adulto/adolescente: 29,90.
const MAX_KIDS = 10;
const price = (type, n) => type === 'adulto' ? 2990 : 2990 + (n - 1) * 1000;
module.exports = { price, MAX_KIDS };
