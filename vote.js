/* Lembrete de voto (IdleHub). Só decide quando atualizar o selo do jogo: o voto em si é sempre
   manual (login Google/Discord + desafio anti-robô; os termos do IdleHub proíbem voto automatizado). */
const PK_VOTE = {
  INTERVAL_MS: 30 * 60000,    // de quanto em quanto tempo abre o modal de voto para atualizar o selo
  FIRST_DELAY_MS: 90000,      // 1ª checagem depois de carregar a página
  // "lastCheck" inicial que faz a 1ª checagem cair FIRST_DELAY_MS depois do boot
  initialLastCheck(now) { return now - this.INTERVAL_MS + this.FIRST_DELAY_MS; },
  // com o voto já liberado não há o que atualizar (o jogo apaga o selo quando o voto é creditado)
  shouldCheck({ enabled, available, busy, modalOpen, now, lastCheck }) {
    return !!enabled && !available && !busy && !modalOpen && now - lastCheck >= this.INTERVAL_MS;
  },
  windowTitle(nick, available) {
    return (available ? '[VOTO] ' : '') + nick + ' · Pokeidle';
  },
};
if (typeof module !== 'undefined') module.exports = PK_VOTE;
