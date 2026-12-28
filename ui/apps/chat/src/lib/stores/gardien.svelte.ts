/**
 * gardienStore - Whether the keeper answers
 *
 * The keeper is a small program of its own on the PC, on a port of its own: it turns the server on
 * and off, shows its logs and updates the harness. `open-gardien.ts` goes to its page.
 */

const PORT = 8070;

class GardienStore {
	isThere = $state(false);

	private asked = false;

	/** Asks whether it is there, until it has answered once. */
	look(): void {
		if (this.asked) return;

		this.asked = true;
		// another port is another origin: whether it answers is all this page may know, and needs
		fetch(`${this.url}etat`, { cache: 'no-store', mode: 'no-cors' }).then(
			() => (this.isThere = true),
			() => (this.asked = false)
		);
	}

	get url(): string {
		return `http://${location.hostname}:${PORT}/`;
	}
}

export const gardienStore = new GardienStore();
