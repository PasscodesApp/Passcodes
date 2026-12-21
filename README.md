# Passcodes

> [!WARNING]
> It is just an open source project. And is current under active development.
> Please, consider using it for fun, and not for real password management. (until we officially release a stable release)
>
> Cuz, by default **`data is stored unencrypted`**. Optional encryption for your usernames, passwords and notes is now available in Settings -> Encryption, but it isn't on by default yet. Android Autofill and the app's own biometric unlock both support it too, behind a separate "Unlock with biometrics" opt-in on the same screen (see `AGENT.md`).

<div align="center">

  <img width="512" height="250" alt="passcodes play store banner" src="https://github.com/user-attachments/assets/88e63483-9930-4ce0-a01e-4564e18b3c71" />

![Static Badge](https://img.shields.io/badge/Release-BETA-pink)
![Visitor Counter (@hehuapei/visitor-badge)](https://visitor-badge.laobi.icu/badge?page_id=JeelDobariya38.Passcodes&format=true)

<a href="https://komistore.app/app/?repo=PasscodesApp/Passcodes"><img height="60" src="assets/images/komi-store.png" /></a>
<a href="https://github.com/PasscodesApp/Passcodes/releases/latest"><img height="60" src="assets/images/github-store.svg" /></a>

</div>

An app that take down the headache of remembering passwords. It is an open source solution that help you in keeping your passwords safe and secure, in your own local storage without ever needing to push them to the cloud.

[Visit Website](https://passcodesapp.github.io/Passcodes-Website/)

> What we think of passcodes?
>
> Password management is one of such thing that is as simple as remember a password yet, it very
> important topic in term of security. So, we as developer of passcodes think to streamline and
> securing the process as much as
> possible. [Read more](https://passcodesapp.github.io/Passcodes-Docs/other-docs/project-overview/)

## TOC

- [Stats](#stats)
  - [Star History](#star-history)
- [Screen Shots](#screen-shots)
- [Features](#features)
- [Installation Steps](#installation-steps)
- [Upgrading Steps](#upgrading-steps)
- [Building The App](#building-the-app)
- [Documentation](#documentation)
  - [Changelog & Release Notes](#changelog--release-notes)
- [Contribution Are Appreciated!!!](#contribution-are-appreciated)
- [Security Policy](#security-policy)
- [License](#license)

## Stats

<details>

<summary> (only accessible for contributors,

with a access token in [star-history.com](https://www.star-history.com))

</summary>

### Star History

<a href="https://www.star-history.com/?repos=PasscodesApp%2FPasscodes&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=PasscodesApp/Passcodes&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=PasscodesApp/Passcodes&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=PasscodesApp/Passcodes&type=date&legend=top-left" />
 </picture>
</a>

</details>

## Screen Shots

<details open>
  <img style="width: 40%; height: 100%; padding-right: 10px" src="https://github.com/user-attachments/assets/b6407ba3-be7f-4a5b-9e17-8e201ecf2ff3" />
  <img style="width: 40%; height: 100%; padding-right: 10px" src="https://github.com/user-attachments/assets/930c18aa-7e38-4a56-a8e4-f5f1d2ee6e38" />
  <img style="width: 40%; height: 100%; padding-right: 10px" src="https://github.com/user-attachments/assets/135f29cb-97ed-4cc3-acd6-4a606e9d8844" />
  <img style="width: 40%; height: 100%; padding-right: 10px" src="https://github.com/user-attachments/assets/0c84450e-608d-4845-8771-2adba562e48d" />
</details>

## Features

- [x] Intuitive UI.
- [ ] Update Checkers & Manager.
- [x] Password Management.
- [x] Autofill.
- [ ] Secure File. (Least Priority, Because it includes permission. Which, I am as developer not
      familiar with 😂)
  - Could be Image. (JPG. PNG ....)
  - Could be Video.
  - Could be any Binary File. (more like won't be a text file)
- [ ] Other Secret Info Management.
  - Could be note. (txt file)
  - Could be any info that can encode as key & value.
    ```json
    {
      "key": "SECRET API KEY",
      "content": "qwerty-let-say",
      "created-at": "...",
      "updated-at": "..."
    }
    ```
- [ ] NON Secret Info Store.
- [x] Encryption and Decryption. (field-level DB encryption for username/password/notes, optional and off by default; Autofill and the app's own biometric unlock both support it behind a separate opt-in)
- [ ] Backup Manager.
- [x] Import/Export Passwords.
- [ ] Extensivity with custom database.
- [ ] Multiple Language Translation.
- [ ] Theme & Customization.
- [ ] Key Manager.
- [ ] Multi Platform Support.

## Installation Steps

1. Go to [our github repository release page](https://github.com/PasscodesApp/Passcodes/releases/latest).

2. Download the APK from your phone. If don't know the architecture of phone, then download APK file
   that has universal in its name.

3. Install the APK and then you can use the app.

It was most shortest and sweetest description (I have ever crafted), For more detailed description,
see the file [installing.md](https://passcodesapp.github.io/Passcodes-Docs/user-docs/installing/)
in `PasscodesApp/Passcodes-Docs`.

## Download Verification

Passcodes publishes Android builds through its official GitHub repository and supported distribution channels. You can verify the signing certificate of a downloaded binary to check whether it matches the expected Passcodes signing identity.

**Official download sources**

- [GitHub Releases](https://github.com/PasscodesApp/Passcodes/releases/latest)
- [Komi Store](https://komistore.app/app/?repo=PasscodesApp/Passcodes)

### Official signing certificate

Production APKs and Android App Bundles (AABs) signed with the project's current release key should match the following certificate fingerprints.

| Property            | Value                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| Certificate owner   | `CN=Jeel Dobariya, OU=Community, O=Community, L=Rajkot, ST=Gujarat, C=IN`                         |
| Signature algorithm | `SHA256withRSA`                                                                                   |
| Public key          | RSA, 2048-bit                                                                                     |
| SHA-256 fingerprint | `84:10:8E:1E:49:3B:8C:02:7D:ED:99:BD:73:64:B9:9F:0E:41:8D:8B:D2:2F:06:B8:C4:3C:1A:76:5B:CD:30:8F` |
| SHA-1 fingerprint   | `F9:55:65:08:7E:BD:15:17:15:C6:CE:D6:FB:27:18:76:EF:34:33:0E`                                     |

These fingerprints identify the expected signing certificate, not the individual APK or AAB file.

## Upgrading Steps

1. Open currently installed passcodes app in your phone.

2. On main screen or sometimes under settings screen, you will find version infomation.

3. Get this version infomation and compare it with [latest release in our github repository](https://github.com/PasscodesApp/Passcodes/releases/latest).

4. If there is a new release on GitHub.

5. Download the APK from your phone. If don't know the architecture of phone, then download APK file that has universal in its name.

6. Install the APK, the prompt from android will say "upgrade" and the app will updated.

## Building The App

1.  Clone the repository on your machine.

    ```bash
    git clone https://github.com/PasscodesApp/Passcodes.git && cd Passcodes
    ```

2.  Install Dependency.

    ```bash
    npm install
    ```

    - NOTE: It is recommend to run expo doctor.

      ```bash
      npx expo-doctor
      ```

3.  Use Expo Go. [download app from here](https://expo.dev/go)

    ```bash
    npm start
    ```

    - NOTE: use expo go that comptitable with the app.. please check the sdk and download from expo go from website. not from store pages..

    - NOTE: This expo go shouldn;t be use if wanna contibute to the repository it for testing & prototyping.. in such cases use dev build.

      ```bash
      npm run build:develop
      ```

It was a general, intuitive, short and sweet description, For more detailed description, Visit the
file [building.md](https://passcodesapp.github.io/Passcodes-Docs/dev-docs/building/) in
`PasscodesApp/Passcodes-Docs`.

## Documentation

You can check out support docs, provided
in [@github:PasscodesApp/Passcodes-Docs](https://passcodesapp.github.io/Passcodes-Docs) Or You can even
seek help on our [Discord community](https://discord.gg/kSSkYq7KAQ)

### Changelog & Release Notes

- [Casual Release
  Notes](https://passcodesapp.github.io/Passcodes-Docs/user-docs/release-notes/)
- [Professional
  Changelog](https://passcodesapp.github.io/Passcodes-Docs/user-docs/changelog/)

## Contribution Are Appreciated!!!

By contributing to project you, accept
the:

- [Terms For Contributions](https://passcodesapp.github.io/Passcodes-Docs/other-docs/terms-for-contributions/)
- [CONTRIBUTING.md](https://passcodesapp.github.io/Passcodes-Docs/CONTRIBUTING/)
- [MIT License](https://passcodesapp.github.io/Passcodes-Docs/LICENSE/).

## Security Policy

Available over at [PasscodesApp/Passcodes-Docs](https://passcodesapp.github.io/Passcodes-Docs/SECURITY/).

## License

Passcodes Project is licensed
under [MIT](https://passcodesapp.github.io/Passcodes-Docs/LICENSE/) License.
Downloading or using the app or any associated stuff would mean that you are okay and have accepted the license's terms.

---

<details>
   <summary>Expo Defualt Readme</summary>

# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.

</details>
