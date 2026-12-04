<!-- Improved compatibility of back to top link -->
<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![MIT License][license-shield]][license-url]

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <h1 align="center">🎬 Nuvio Streams</h1>
  <p align="center">
    Direct HTTP streaming addon for Stremio
    <br />
    Multiple providers • No P2P • Customizable quality settings
    <br />
    <br />
    <a href="https://nuviostreams.hayd.uk"><strong>Try Public Instance »</strong></a>
    <br />
    <br />
    <a href="https://nuviostreams.hayd.uk">View Demo</a>
    ·
    <a href="https://github.com/MohammedArab1/NuvioStreamsAddon/issues/new">Report Bug</a>
    ·
    <a href="https://github.com/MohammedArab1/NuvioStreamsAddon/issues/new">Request Feature</a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#key-features">Key Features</a></li>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li><a href="#public-instance">Public Instance</a></li>
    <li><a href="#getting-started">Getting Started</a></li>
    <li><a href="#documentation">Documentation</a></li>
    <li><a href="#usage-notes">Usage Notes</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#support">Support</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->
## About The Project

Nuvio Streams is a powerful Stremio addon that provides direct HTTP streaming links for movies and TV shows from multiple online providers. Unlike torrent-based solutions, this addon focuses on delivering reliable, direct streams without P2P requirements.

**Perfect for users who:**
* Prefer direct HTTP streaming over debrid services
* Want customizable provider and quality settings  
* Need reliable streaming without torrents/P2P
* Are willing to configure personal cookies for optimal performance

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Key Features

* **🌐 Multiple Sources** - Aggregates direct HTTP streams without P2P
* **Personal Cookie Support** - Get your own quota and access to 4K/HDR content
* **🎯 Quality Filtering** - Set minimum quality requirements
* **🔒 No P2P/Torrents** - Only direct HTTP streams
* **🎬 Full Compatibility** - Supports TMDB & IMDb IDs
* **Easy Configuration** - Web-based settings management

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![Node.js][Node.js]][Node-url]
* [![Express.js][Express.js]][Express-url]
* [![JavaScript][JavaScript]][JavaScript-url]

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- PUBLIC INSTANCE -->
## Public Instance

**🌍 Current Public Instance:** [https://nuviostreams.hayd.uk](https://nuviostreams.hayd.uk)

* 💡 For the most reliable experience, consider self-hosting your own instance

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

Self-hosting provides the best experience with full access and personalized performance. For detailed setup and configuration instructions, please refer to our documentation.

**[View the Self-Hosting Guide](docs/SELF_HOSTING.md)**

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- DOCUMENTATION -->
## Documentation

Full documentation lives in [`docs/`](docs/README.md):

| Guide | Contents |
|---|---|
| [Self-hosting](docs/SELF_HOSTING.md) | Local install, configuration, cookies, proxies |
| [Deployment](docs/DEPLOY.md) | Docker Compose, Ansible, Cloudflare Tunnel |
| [Provider status](docs/PROVIDERS.md) | Current providers and verification workflow |
| [Provider candidates](docs/PROVIDER_CANDIDATES.md) | Next providers to implement, source lists, porting checklist |
| [Architecture](docs/ARCHITECTURE.md) | Request/provider flow and security invariants |
| [Canary](docs/CANARY.md) | Real playback checks and health reports |
| [Work queue](docs/TODO.md) | Current tasks and project state |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- USAGE NOTES -->
## Usage Notes

### Troubleshooting

If some links are missing, try a refresh or a second attempt (caching may help). If a site is blocked in your region, consider using a proxy and configure proxy URLs in your `.env` file.

### Provider Development

See [docs/PROVIDERS.md](docs/PROVIDERS.md) for the current provider status
matrix, the diagnostic harness, and the workflow for reviving a broken
provider. See [docs/PROVIDER_CANDIDATES.md](docs/PROVIDER_CANDIDATES.md) for the
next providers to audit and the source lists used to find them.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

Contributions make the open source community amazing! Any contributions are **greatly appreciated**.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

### Ways to Contribute

* 🔧 **Code Contributions** - Improve core features or add new ones
* 🐛 **Bug Reports** - Help identify and fix issues
* 💡 **Feature Requests** - Suggest improvements
* **Documentation** - Improve or translate docs
* 🧪 **Testing** - Test on different platforms

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- SUPPORT -->
## Support

If you find Nuvio Streams useful, consider supporting development:

* **GitHub Star** - Show your support
* **Share** - Tell others about the project

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- LICENSE -->
## License

Distributed under the MIT License. See `LICENSE` for more information.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTACT -->
## Contact

**Project Links:**
* GitHub: [https://github.com/MohammedArab1](https://github.com/MohammedArab1)
* Issues: [https://github.com/MohammedArab1/NuvioStreamsAddon/issues](https://github.com/MohammedArab1/NuvioStreamsAddon/issues)
* Public Instance: [https://nuviostreams.hayd.uk](https://nuviostreams.hayd.uk)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ACKNOWLEDGMENTS -->
## Acknowledgments

* [tapframe/NuvioStreamsAddon](https://github.com/tapframe/NuvioStreamsAddon) - original project
* [TMDB](https://www.themoviedb.org/) - Movie/TV metadata
* [Stremio](https://www.stremio.com/) - Streaming platform
* [ScraperAPI](https://www.scraperapi.com/) - Anti-scraping solution
* [Netlify](https://www.netlify.com/) - Proxy hosting
* Community contributors and testers

**Disclaimer:** This addon scrapes third-party websites. Users are responsible for compliance with terms of service and local laws. For educational and personal use only.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
[contributors-shield]: https://img.shields.io/github/contributors/MohammedArab1/NuvioStreamsAddon.svg?style=for-the-badge
[contributors-url]: https://github.com/MohammedArab1/NuvioStreamsAddon/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/MohammedArab1/NuvioStreamsAddon.svg?style=for-the-badge
[forks-url]: https://github.com/MohammedArab1/NuvioStreamsAddon/network/members
[stars-shield]: https://img.shields.io/github/stars/MohammedArab1/NuvioStreamsAddon.svg?style=for-the-badge
[stars-url]: https://github.com/MohammedArab1/NuvioStreamsAddon/stargazers
[issues-shield]: https://img.shields.io/github/issues/MohammedArab1/NuvioStreamsAddon.svg?style=for-the-badge
[issues-url]: https://github.com/MohammedArab1/NuvioStreamsAddon/issues
[license-shield]: https://img.shields.io/github/license/MohammedArab1/NuvioStreamsAddon.svg?style=for-the-badge
[license-url]: https://github.com/MohammedArab1/NuvioStreamsAddon/blob/master/LICENSE

[Node.js]: https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white
[Node-url]: https://nodejs.org/
[Express.js]: https://img.shields.io/badge/Express.js-404D59?style=for-the-badge&logo=express&logoColor=white
[Express-url]: https://expressjs.com/
[JavaScript]: https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black
[JavaScript-url]: https://developer.mozilla.org/en-US/docs/Web/JavaScript
