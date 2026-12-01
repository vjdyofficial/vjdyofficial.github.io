/* Minimal Markdown fetcher with links, tables, images, and HTML support. */
(() => {
	const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
		'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
	})[char]);

	function renderInline(source) {
		const tokens = [];
		const keep = (html) => {
			const marker = `\u0000${tokens.length}\u0000`;
			tokens.push(html);
			return marker;
		};

		let text = escapeHtml(source);
		text = text
			.replace(/<[^>]+>/g, (tag) => keep(tag))
			.replace(/!\[([^\]]*)\]\(([^\s)]+)(?:\s+["']([^"']*)["'])?\)/g, (_, alt, src, title) => {
				const titleAttribute = title ? ` title="${title}"` : '';
				return keep(`<img src="${src}" alt="${alt}"${titleAttribute}>`);
			})
			.replace(/\[([^\]]+)\]\(([^\s)]+)(?:\s+["']([^"']*)["'])?\)/g, (_, label, href, title) => {
				const titleAttribute = title ? ` title="${title}"` : '';
				return keep(`<a href="${href}"${titleAttribute}>${renderInline(label)}</a>`);
			})
			.replace(/`([^`]+)`/g, (_, value) => keep(`<code>${value}</code>`));

		text = text
			.replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a, b) => `<strong>${a || b}</strong>`)
			.replace(/~~(.+?)~~/g, '<del>$1</del>')
			.replace(/\+\+(.+?)\+\+/g, '<u>$1</u>')
			.replace(/\*(.+?)\*|_(.+?)_/g, (_, a, b) => `<em>${a || b}</em>`);

		return text.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)]);
	}

	function splitTableRow(line) {
		return line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
	}

	function isTableDivider(line) {
		const cells = splitTableRow(line);
		return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
	}

	function render(markdown) {
		const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
		const html = [];
		let paragraph = [];
		let quote = [];
		let fencedCode = null;

		const flushParagraph = () => {
			if (paragraph.length) {
				html.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`);
				paragraph = [];
			}
		};
		const flushQuote = () => {
			if (quote.length) {
				html.push(`<blockquote class="blockquote">${quote.map((line) => `<p>${renderInline(line)}</p>`).join('')}</blockquote>`);
				quote = [];
			}
		};

		for (let index = 0; index < lines.length; index += 1) {
			const line = lines[index];
			const fence = line.match(/^\s*```\s*([\w+-]*)\s*$/);
			if (fence) {
				flushParagraph();
				flushQuote();
				if (fencedCode) {
					const language = fencedCode.language ? ` class="language-${escapeHtml(fencedCode.language)}"` : '';
					html.push(`<pre><code${language}>${escapeHtml(fencedCode.lines.join('\n'))}</code></pre>`);
					fencedCode = null;
				} else {
					fencedCode = { language: fence[1], lines: [] };
				}
				continue;
			}
			if (fencedCode) {
				fencedCode.lines.push(line);
				continue;
			}

			const nextLine = lines[index + 1] || '';
			const headerCells = splitTableRow(line);
			if (headerCells.length > 1 && isTableDivider(nextLine)) {
				flushParagraph();
				flushQuote();
				const alignments = splitTableRow(nextLine).map((cell) =>
					cell.startsWith(':') && cell.endsWith(':') ? 'center' :
					cell.endsWith(':') ? 'right' : cell.startsWith(':') ? 'left' : ''
				);
				const tableHtml = ['<table>', '<thead>', '<tr>'];
				headerCells.forEach((cell, cellIndex) => {
					const align = alignments[cellIndex] ? ` align="${alignments[cellIndex]}"` : '';
					tableHtml.push(`<th${align}>${renderInline(cell)}</th>`);
				});
				tableHtml.push('</tr>', '</thead>', '<tbody>');
				index += 1;
				while (index + 1 < lines.length && lines[index + 1].includes('|')) {
					index += 1;
					const cells = splitTableRow(lines[index]);
					tableHtml.push('<tr>');
					headerCells.forEach((_, cellIndex) => {
						const align = alignments[cellIndex] ? ` align="${alignments[cellIndex]}"` : '';
						tableHtml.push(`<td${align}>${renderInline(cells[cellIndex] || '')}</td>`);
					});
					tableHtml.push('</tr>');
				}
				tableHtml.push('</tbody>', '</table>');
				html.push(tableHtml.join(''));
				continue;
			}

			const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
			const quoteLine = line.match(/^\s{0,3}>\s?(.*)$/);
			if (heading) {
				flushParagraph();
				flushQuote();
				const level = heading[1].length;
				html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
			} else if (quoteLine) {
				flushParagraph();
				quote.push(quoteLine[1]);
			} else if (!line.trim()) {
				flushParagraph();
				flushQuote();
			} else if (/^\s*<[^>]+>/.test(line)) {
				flushParagraph();
				flushQuote();
				html.push(line);
			} else {
				flushQuote();
				paragraph.push(line);
			}
		}

		if (fencedCode) html.push(`<pre><code>${escapeHtml(fencedCode.lines.join('\n'))}</code></pre>`);
		flushParagraph();
		flushQuote();
		return html.join('\n');
	}

	async function fetchMarkdown(url, target) {
		const response = await fetch(url);
		if (!response.ok) throw new Error(`Markdown fetch failed (${response.status})`);
		const rendered = render(await response.text());
		const element = typeof target === 'string' ? document.querySelector(target) : target;
		if (element) element.innerHTML = rendered;
		return rendered;
	}

	window.SFXStudioMarkdown = { fetch: fetchMarkdown, render };
})();

window.SFXStudioMarkdown.fetch('guides/INTRODUCTION.md', '#markdowncontent').catch((error) => console.error(error));

