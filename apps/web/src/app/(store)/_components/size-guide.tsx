import type { GuideBlock } from "@/storefront/sizes";

export function SizeGuide({ blocks }: { blocks: GuideBlock[] }) {
  return (
    <div className="size-guide">
      {blocks.map((block, index) =>
        "text" in block ? (
          <p key={index} className="pre">{block.text}</p>
        ) : (
          <table key={index}>
            <thead>
              <tr>
                <th scope="col">Size</th>
                {block.columns.map((column) => <th key={column} scope="col">{column}</th>)}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row.size}>
                  <th scope="row">{row.size}</th>
                  {row.cells.map((cell, column) => (
                    <td key={column}>{cell.inches} in{cell.cm ? <small>{cell.cm} cm</small> : null}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ),
      )}
    </div>
  );
}
