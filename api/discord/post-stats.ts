import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { eventName, eventUrl, clashUrl, standings, totals, includeTop3, includeTop10, overallStandings, includeChallongeLink, mode } = req.body;
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;

  if (!webhookUrl) {
    return res.status(500).json({ error: "DISCORD_WEBHOOK_URL is not configured." });
  }

  // Format Standings with medals for top 3 and specific win condition format
  const medals = ["🥇", "🥈", "🥉"];
  const divider = "▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬";
  
  const fields = [];

  if (mode === 'current') {
    let displayStandings = standings || [];
    if (includeTop3) {
      displayStandings = displayStandings.slice(0, 3);
    } else if (includeTop10) {
      displayStandings = displayStandings.slice(0, 10);
    }

    // Featured Top 10 (Detailed)
    let featuredStandings = displayStandings.slice(0, 10).map((s: any, i: number) => {
      const rankIndicator = medals[i] || `**${i + 1}.**`;
      const stats = `\`${s.wins || 0}W-${s.losses || 0}L\` • \`${s.points || 0} pts\``;
      const details = `\`BUR:${s.bur || 0} | EXT:${s.ext || 0} | OVR:${s.ovr || 0} | SPN:${s.spn || 0} | PEN:${s.pen || 0}\``;
      
      return `${rankIndicator} **${s.name || 'Unknown'}**\n${stats}\n${details}\n${divider}`;
    }).join('\n');

    // Add Link to clash website at the end of the list
    if (featuredStandings && clashUrl) {
      featuredStandings += `\n- **[View full stats on Clash Website](${clashUrl})**`;
    }

    // Compact 11+ (High Density)
    const remainingStandings = displayStandings.slice(10).map((s: any, i: number) => {
      return `\`#${i + 11}\` **${s.name}** (${s.wins}-${s.losses}) \`B:${s.bur}|E:${s.ext}|O:${s.ovr}\``;
    }).join(' • ');

    if (totals) {
      const safeTotals = {
        matches: totals?.matches || 0,
        xtr: totals?.xtr || 0,
        ovr: totals?.ovr || 0,
        bur: totals?.bur || 0,
        spn: totals?.spn || 0,
      };
      fields.push({
        name: "📊 Event Totals",
        value: `**Matches:** \`${safeTotals.matches}\`\n**Xtreme:** \`${safeTotals.xtr}\` • **Over:** \`${safeTotals.ovr}\`\n**Burst:** \`${safeTotals.bur}\` • **Spin:** \`${safeTotals.spn}\``,
        inline: false
      });
    }

    if (displayStandings.length > 0) {
      let standingsTitle = "Top 10 ranking spots!";
      if (includeTop3) standingsTitle = "Top 3 ranking spots!";
      else if (!includeTop10 && displayStandings.length > 10) standingsTitle = "Tournament Standings";

      fields.push({
        name: standingsTitle,
        value: featuredStandings || "No standings data available",
        inline: false
      });

      // Only add "Rest of Field" if there are more than 10 players and we aren't limiting to top 3/10
      if (remainingStandings && !includeTop3 && !includeTop10) {
        // Discord field limit is 1024, so we truncate if needed
        const truncatedRemaining = remainingStandings.length > 1000 
          ? remainingStandings.substring(0, 997) + "..." 
          : remainingStandings;
          
        fields.push({
          name: "📋 Full Field Rankings",
          value: truncatedRemaining,
          inline: false
        });
      }
    }
  } else {
    // Overall mode
    if (overallStandings && overallStandings.length > 0) {
      let displayOverall = overallStandings;
      if (includeTop3) {
        displayOverall = displayOverall.slice(0, 3);
      } else if (includeTop10) {
        displayOverall = displayOverall.slice(0, 10);
      }

      let overallFormatted = displayOverall.map((s: any, i: number) => {
        const rankIndicator = medals[i] || `**${i + 1}.**`;
        return `${rankIndicator} **${s.name}** • \`${s.points} pts\` (\`${s.wins}W-${s.losses}L\`)`;
      }).join('\n');

      // Add Link to clash website at the end of the list
      if (overallFormatted && clashUrl) {
        overallFormatted += `\n- **[View full stats on Clash Website](${clashUrl})**`;
      }

      let title = "Top 10 ranking spots!";
      if (includeTop3) title = "Top 3 ranking spots!";
      else if (!includeTop10 && displayOverall.length > 10) title = "🌍 Overall Rankings";

      fields.push({
        name: title,
        value: overallFormatted,
        inline: false
      });
    }
  }

  let content = "";
  if (includeChallongeLink && eventUrl) {
    content = `Stay up to date with the action here!\nLINK: ${eventUrl}`;
  }

  const embed: any = {
    title: mode === 'overall' ? "🌍 Overall Standings" : `🏆 ${(eventName || 'Tournament').substring(0, 250)} - Results`,
    color: mode === 'overall' ? 0x10B981 : 0x5865F2,
    description: mode === 'overall' ? "Global rankings across all events." : (eventUrl ? `🔗 **[View Full Bracket on Challonge](${eventUrl})**` : "Tournament results breakdown."),
    fields,
    timestamp: new Date().toISOString(),
    footer: {
      text: "Clash Stats Pro • Tournament Manager",
    }
  };

  // Only set URL if it's a valid absolute URL
  if (eventUrl && (eventUrl.startsWith('http://') || eventUrl.startsWith('https://'))) {
    embed.url = eventUrl;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, embeds: [embed] }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Discord Webhook Error Response:", errorText);
      throw new Error(`Discord API error: ${response.status} ${errorText}`);
    }
    res.json({ success: true });
  } catch (error: any) {
    console.error("Discord Webhook Error:", error);
    res.status(500).json({ error: "Failed to post to Discord", details: error.message });
  }
}
