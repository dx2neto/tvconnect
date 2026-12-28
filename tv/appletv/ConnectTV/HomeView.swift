import SwiftUI

struct HomeView: View {
    @EnvironmentObject var model: AppModel
    @State private var playing: Channel?
    @State private var confirmExit = false
    @State private var refreshing = false

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 40) {
                HStack(spacing: 30) {
                    Image("Logo").resizable().scaledToFit().frame(height: 70)
                    Spacer()
                    Text(model.savedUser).foregroundStyle(.secondary)
                    Button("Sair") { confirmExit = true }
                }
                if model.groups.isEmpty {
                    VStack(alignment: .leading, spacing: 24) {
                        Text("Nenhum canal disponível na sua assinatura agora.").font(.title3)
                        Button(refreshing ? "Atualizando…" : "Atualizar") { refresh() }
                            .disabled(refreshing)
                    }
                    .padding(.top, 60)
                }
                ForEach(model.groups) { g in
                    VStack(alignment: .leading, spacing: 12) {
                        Text(g.name).font(.title3).bold()
                        ScrollView(.horizontal) {
                            LazyHStack(spacing: 40) {
                                ForEach(g.channels) { c in
                                    Button { playing = c } label: { ChannelCard(channel: c) }
                                        .buttonStyle(.card)
                                }
                            }
                            .padding(.vertical, 30)
                            .padding(.horizontal, 10)
                        }
                        .scrollClipDisabled()
                    }
                }
            }
            .padding(.vertical, 20)
        }
        .fullScreenCover(item: $playing) { c in
            PlayerScreen(start: c).environmentObject(model)
        }
        .confirmationDialog("Sair da conta?", isPresented: $confirmExit, titleVisibility: .visible) {
            Button("Sair", role: .destructive) { model.signOut() }
            Button("Cancelar", role: .cancel) {}
        }
    }

    private func refresh() {
        refreshing = true
        Task {
            do { try await model.reloadChannels() } catch { model.errorMessage = AppModel.message(error) }
            refreshing = false
        }
    }
}

struct ChannelCard: View {
    let channel: Channel

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                Theme.card
                AsyncImage(url: channel.logo) { img in
                    img.resizable().scaledToFit().padding(24)
                } placeholder: {
                    Text(channel.name)
                        .font(.headline)
                        .multilineTextAlignment(.center)
                        .padding()
                }
            }
            .frame(width: 300, height: 170)
            HStack(spacing: 12) {
                if !channel.number.isEmpty {
                    Text(channel.number).bold().foregroundStyle(Theme.pink)
                }
                Text(channel.name).lineLimit(1)
            }
            .font(.caption)
            .padding(.horizontal, 12)
            .frame(width: 300, height: 56)
            .background(Color.black.opacity(0.35))
        }
    }
}
